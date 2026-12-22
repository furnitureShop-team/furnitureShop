import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import type { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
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
import { RealtimeService } from './realtime.service.js';
import { MAX_SOCKETS_PER_USER, StaffGateway } from './staff.gateway.js';
import { AppSocketAdapter, SOCKET_PATH } from './socket-adapter.js';
import { RealtimeEvent } from './realtime.events.js';

const SECRET = 'x'.repeat(48);
const ALLOWED_ORIGIN = 'https://shop.example.com';

const users: Record<string, { id: string; role: Role; authVersion: number }> = {
  admin: { id: 'admin-1', role: Role.ADMIN, authVersion: 0 },
  manager: { id: 'manager-1', role: Role.MANAGER, authVersion: 0 },
  customer: { id: 'customer-1', role: Role.USER, authVersion: 0 },
  // Signed out everywhere (password changed): older tokens are revoked.
  revoked: { id: 'revoked-1', role: Role.ADMIN, authVersion: 1 },
};

describe('StaffGateway (Socket.IO)', () => {
  let app: INestApplication;
  let url: string;
  let jwt: JwtService;
  let realtime: RealtimeService;
  const clients: ClientSocket[] = [];

  const prisma = {
    user: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          Object.values(users).find((user) => user.id === where.id) ?? null,
        ),
      ),
    },
  };

  const token = (
    user: { id: string },
    options: { expiresIn?: number; tokenUse?: string } = {},
  ) =>
    jwt.sign(
      { sub: user.id, tokenUse: options.tokenUse ?? 'access' },
      { expiresIn: options.expiresIn ?? 900 },
    );

  const connect = (
    auth: Record<string, unknown>,
    origin: string | undefined = ALLOWED_ORIGIN,
  ) => {
    const client = io(`${url}/staff`, {
      path: SOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      auth,
      extraHeaders: origin ? { origin } : {},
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
      imports: [
        JwtModule.register({
          secret: SECRET,
          signOptions: { algorithm: 'HS256' },
          verifyOptions: { algorithms: ['HS256'] },
        }),
      ],
      providers: [
        StaffGateway,
        RealtimeService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new AppSocketAdapter(app, [ALLOWED_ORIGIN]));
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    jwt = moduleRef.get(JwtService);
    realtime = moduleRef.get(RealtimeService);
  });

  afterEach(() => {
    for (const client of clients.splice(0)) client.disconnect();
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts staff and delivers events only to the addressed user', async () => {
    const admin = connect({ token: token(users.admin) });
    const manager = connect({ token: token(users.manager) });
    await Promise.all([connected(admin), connected(manager)]);

    const managerEvents: unknown[] = [];
    manager.on(RealtimeEvent.NotificationNew, (payload) =>
      managerEvents.push(payload),
    );
    const received = new Promise((resolve) =>
      admin.once(RealtimeEvent.NotificationNew, resolve),
    );

    realtime.toUser(users.admin.id, RealtimeEvent.NotificationNew, {
      id: 'n1',
    });

    await expect(received).resolves.toEqual({ id: 'n1' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(managerEvents).toEqual([]);
  });

  it('delivers role broadcasts to that role only', async () => {
    const admin = connect({ token: token(users.admin) });
    const manager = connect({ token: token(users.manager) });
    await Promise.all([connected(admin), connected(manager)]);

    const adminEvents: unknown[] = [];
    admin.on(RealtimeEvent.SupportMessage, (payload) =>
      adminEvents.push(payload),
    );
    const received = new Promise((resolve) =>
      manager.once(RealtimeEvent.SupportMessage, resolve),
    );

    realtime.toRoles([Role.MANAGER], RealtimeEvent.SupportMessage, { id: 'm' });

    await expect(received).resolves.toEqual({ id: 'm' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(adminEvents).toEqual([]);
  });

  it.each([
    ['no token', () => ({})],
    ['a malformed token', () => ({ token: 'not-a-jwt' })],
    ['a customer token', () => ({ token: token(users.customer) })],
    [
      'a refresh token',
      () => ({ token: token(users.admin, { tokenUse: 'refresh' }) }),
    ],
    ['a token of a deleted user', () => ({ token: token({ id: 'gone' }) })],
    [
      'a token revoked by a password change',
      () => ({ token: token(users.revoked) }),
    ],
  ])('rejects %s', async (_name, auth) => {
    await expect(refused(connect(auth()))).resolves.toBe('unauthorized');
  });

  it('rejects handshakes from another site', async () => {
    const client = connect(
      { token: token(users.admin) },
      'https://evil.example.com',
    );
    await expect(refused(client)).resolves.toBeTruthy();
  });

  it('closes the socket when the access token expires', async () => {
    const client = connect({ token: token(users.admin, { expiresIn: 1 }) });
    await connected(client);
    const reason = await new Promise((resolve) =>
      client.once('disconnect', resolve),
    );
    expect(reason).toBe('io server disconnect');
  });

  it('limits concurrent sockets per user', async () => {
    const accepted = Array.from({ length: MAX_SOCKETS_PER_USER }, () =>
      connect({ token: token(users.manager) }),
    );
    await Promise.all(accepted.map(connected));

    await expect(
      refused(connect({ token: token(users.manager) })),
    ).resolves.toBe('too_many_connections');

    // A closed socket frees its slot.
    accepted[0].disconnect();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(
      connected(connect({ token: token(users.manager) })),
    ).resolves.toBeUndefined();
  });
});
