import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { configureApp } from '../configure-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

describe('SupportController (HTTP)', () => {
  let app: INestApplication;
  const support = {
    getVisitorConversation: vi.fn(),
    start: vi.fn(),
    sendCustomerMessage: vi.fn(),
  };
  const token = 'b'.repeat(43);
  const jwt = { verifyAsync: vi.fn() };
  const prisma = { user: { findUnique: vi.fn() } };
  const signIn = () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) + 600,
      tokenUse: 'access',
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'USER',
      authVersion: 0,
    });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SupportController],
      providers: [
        { provide: SupportService, useValue: support },
        OptionalJwtAuthGuard,
        { provide: JwtService, useValue: jwt },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => vi.resetAllMocks());

  afterAll(async () => {
    await app.close();
  });

  it('sets an httpOnly session cookie scoped to /api when a conversation starts', async () => {
    support.start.mockResolvedValue({ token, conversation: { id: 'conv-1' } });

    const response = await request(app.getHttpServer())
      .post('/support/conversation')
      .send({ name: 'Азамат', message: 'Здравствуйте' })
      .expect(201);

    expect(response.body).toEqual({ conversation: { id: 'conv-1' } });
    expect(JSON.stringify(response.body)).not.toContain(token);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toContain(`support_session=${token}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(support.start).toHaveBeenCalledWith(
      { token: null, userId: null },
      'Азамат',
      'Здравствуйте',
    );
  });

  it('starts a signed-in conversation for the account and sets no cookie', async () => {
    signIn();
    support.start.mockResolvedValue({
      token: null,
      conversation: { id: 'conv-2' },
    });

    const response = await request(app.getHttpServer())
      .post('/support/conversation')
      .set('Authorization', 'Bearer access-token')
      .set('Cookie', `support_session=${token}`)
      .send({ message: 'Здравствуйте' })
      .expect(201);

    expect(response.headers['set-cookie']).toBeUndefined();
    expect(support.start).toHaveBeenCalledWith(
      { token, userId: 'user-1' },
      undefined,
      'Здравствуйте',
    );
  });

  it('answers 401 to an expired token instead of showing the guest chat', async () => {
    jwt.verifyAsync.mockRejectedValue(new Error('jwt expired'));

    await request(app.getHttpServer())
      .get('/support/conversation')
      .set('Authorization', 'Bearer expired')
      .set('Cookie', `support_session=${token}`)
      .expect(401);
    expect(support.getVisitorConversation).not.toHaveBeenCalled();
  });

  it('passes the session from the cookie, never from the body', async () => {
    support.sendCustomerMessage.mockResolvedValue({ id: 'm' });

    await request(app.getHttpServer())
      .post('/support/conversation/messages')
      .set('Cookie', `support_session=${token}`)
      .send({ body: 'Есть доставка?' })
      .expect(201);
    expect(support.sendCustomerMessage).toHaveBeenCalledWith(
      { token, userId: null },
      'Есть доставка?',
    );

    await request(app.getHttpServer())
      .post('/support/conversation/messages')
      .send({ body: 'x', conversationId: 'conv-2' })
      .expect(400);
  });
});
