import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  createSupportSessionToken,
  hashSupportSessionToken,
} from '../support/support-session.js';
import { RealtimeService } from './realtime.service.js';
import {
  MAX_SOCKETS_PER_CONVERSATION,
  SupportGateway,
} from './support.gateway.js';
import { AppSocketAdapter, SOCKET_PATH } from './socket-adapter.js';
import { RealtimeEvent } from './realtime.events.js';

describe('SupportGateway (Socket.IO)', () => {
  let app: INestApplication;
  let url: string;
  let realtime: RealtimeService;
  const clients: ClientSocket[] = [];
  const tokenA = createSupportSessionToken();
  const tokenB = createSupportSessionToken();
  const conversations = new Map([
    [hashSupportSessionToken(tokenA), 'conv-a'],
    [hashSupportSessionToken(tokenB), 'conv-b'],
  ]);

  const prisma = {
    supportConversation: {
      findUnique: vi.fn(
        ({ where }: { where: { sessionTokenHash: string } }) => {
          const id = conversations.get(where.sessionTokenHash);
          return Promise.resolve(id ? { id } : null);
        },
      ),
    },
  };

  const connect = (cookie?: string) => {
    const client = io(`${url}/support`, {
      path: SOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: cookie ? { cookie } : {},
    });
    clients.push(client);
    return client;
  };
  const connected = (client: ClientSocket) =>
    new Promise<void>((resolve, reject) => {
      client.once('connect', () => resolve());
      client.once('connect_error', reject);
    });
  const refused = (client: ClientSocket) =>
    new Promise<string>((resolve, reject) => {
      client.once('connect', () => reject(new Error('connected')));
      client.once('connect_error', (error) => resolve(error.message));
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        SupportGateway,
        RealtimeService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new AppSocketAdapter(app));
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    realtime = moduleRef.get(RealtimeService);
  });

  afterEach(() => {
    for (const client of clients.splice(0)) client.disconnect();
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses visitors without a conversation cookie', async () => {
    await expect(refused(connect())).resolves.toBe('no_conversation');
    await expect(
      refused(connect(`support_session=${createSupportSessionToken()}`)),
    ).resolves.toBe('no_conversation');
  });

  it('delivers a conversation’s events only to that conversation', async () => {
    const visitorA = connect(`support_session=${tokenA}`);
    const visitorB = connect(`support_session=${tokenB}`);
    await Promise.all([connected(visitorA), connected(visitorB)]);

    const leaked: unknown[] = [];
    visitorB.on(RealtimeEvent.SupportMessage, (payload) =>
      leaked.push(payload),
    );
    const received = new Promise((resolve) =>
      visitorA.once(RealtimeEvent.SupportMessage, resolve),
    );

    realtime.toConversation('conv-a', RealtimeEvent.SupportMessage, {
      id: 'm',
    });

    await expect(received).resolves.toEqual({ id: 'm' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(leaked).toEqual([]);
  });

  it('limits sockets per conversation', async () => {
    const tabs = Array.from({ length: MAX_SOCKETS_PER_CONVERSATION }, () =>
      connect(`support_session=${tokenA}`),
    );
    await Promise.all(tabs.map(connected));
    await expect(refused(connect(`support_session=${tokenA}`))).resolves.toBe(
      'too_many_connections',
    );
  });
});
