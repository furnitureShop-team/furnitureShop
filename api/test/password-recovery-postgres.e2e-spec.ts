import { BadRequestException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PasswordResetEmailService } from '../src/auth/password-reset-email.service.js';

type Delivery = { email: string; url: string; code: string; locale: string };
const generic = {
  message:
    'If an account exists for this email address, we’ve sent reset instructions.',
  resendAfterSeconds: 120,
};
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

type ResetCodeOperations = {
  getValidPasswordResetCode(
    email: string,
    code: string,
  ): Promise<{ userId: string; codeHash: string }>;
  recordInvalidResetCode(
    userId: string,
    codeHash: string,
    now: Date,
  ): Promise<void>;
};

describe('Password recovery lifecycle on PostgreSQL', () => {
  const prisma = new PrismaClient();
  const send = vi.fn();
  let app: INestApplication;
  let auth: AuthService;
  let id: string;
  let email: string;
  let delivery: Delivery;

  beforeAll(async () => {
    vi.stubEnv('AUTH_FORGOT_PASSWORD_LIMIT', '1000');
    vi.stubEnv('AUTH_RESET_PASSWORD_LIMIT', '1000');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordResetEmailService)
      .useValue({ sendPasswordResetEmail: send })
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    auth = app.get(AuthService);
  });

  beforeEach(async () => {
    id = randomUUID();
    email = `task242-${id}@example.test`;
    await prisma.user.create({
      data: {
        id,
        email,
        username: `task242-${id}`,
        password: 'unused-test-hash',
      },
    });
    send
      .mockReset()
      .mockImplementation(
        async (email: string, url: string, code: string, locale: string) => {
          delivery = { email, url, code, locale };
        },
      );
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await prisma.user.delete({ where: { id } });
  });
  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  const forgot = (email: string, locale?: string) =>
    request(app.getHttpServer())
      .post('/auth/forgot-password')
      .set('Accept-Language', 'en-US')
      .send({ email, ...(locale && { locale }) });
  const state = (id: string) =>
    prisma.user.findUniqueOrThrow({ where: { id } });
  const expireCooldown = (id: string) =>
    prisma.user.update({
      where: { id },
      data: { passwordResetRequestedAt: new Date(Date.now() - 121_000) },
    });
  const token = (delivery: Delivery) =>
    new URL(delivery.url).searchParams.get('token')!;

  it('invalidates only the current challenge at five concurrent failures and permits a new recovery', async () => {
    await forgot(email, 'ky').expect(200, generic);
    const first = delivery;
    const wrong = first.code === '00000000' ? '11111111' : '00000000';
    const failures = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app.getHttpServer())
          .post('/auth/verify-reset-code')
          .send({ email, code: wrong }),
      ),
    );
    expect(failures.every((response) => response.status === 400)).toBe(true);
    const exhausted = await state(id);
    expect(exhausted.passwordResetAttempts).toBe(5);
    expect(exhausted.passwordResetLockedUntil).toBeNull();
    expect(exhausted.passwordResetTokenHash).toBeNull();
    expect(exhausted.passwordResetCodeHash).toBeNull();
    await expect(
      auth.resetPassword({ token: token(first) }, 'new-test-password'),
    ).rejects.toBeInstanceOf(BadRequestException);
    // Existing resend cooldown remains effective, independent of failed guesses.
    await forgot(email, 'ky').expect(200, generic);
    expect(send).toHaveBeenCalledTimes(1);
    await expireCooldown(id);
    await forgot(email, 'ky').expect(200, generic);
    expect(send).toHaveBeenCalledTimes(2);
    await auth.resetPassword(
      { email, code: delivery.code },
      'new-test-password',
    );
    expect((await state(id)).authVersion).toBe(1);
    await expect(
      auth.resetPassword({ token: token(delivery) }, 'other-test-password'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['ru', 'ky', 'en'])(
    'uses the selected %s locale and the same two-minute expiry without extending on verify',
    async (locale) => {
      const start = Date.now();
      await forgot(email, locale).expect(200, generic);
      expect(delivery.locale).toBe(locale);
      expect(new URL(delivery.url).pathname).toBe(`/${locale}/reset-password`);
      const before = await state(id);
      expect(
        before.passwordResetTokenExpiresAt!.getTime(),
      ).toBeGreaterThanOrEqual(start + 120_000);
      expect(before.passwordResetTokenExpiresAt!.getTime()).toBeLessThanOrEqual(
        Date.now() + 120_000,
      );
      await auth.verifyPasswordResetCode(email, delivery.code);
      expect((await state(id)).passwordResetTokenExpiresAt).toEqual(
        before.passwordResetTokenExpiresAt,
      );
      await prisma.user.update({
        where: { id },
        data: { passwordResetTokenExpiresAt: new Date(Date.now() - 1) },
      });
      await expect(
        auth.verifyPasswordResetCode(email, delivery.code),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        auth.resetPassword({ token: token(delivery) }, 'test-password'),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('defaults to Russian, rejects unsupported locales and keeps unknown-account responses generic', async () => {
    await forgot(email).expect(200, generic);
    expect(delivery.locale).toBe('ru');
    await forgot(email, 'de').expect(400);
    await forgot('missing@example.test', 'ky').expect(200, generic);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('releases a failed issuance without changing the generic response or blocking a retry', async () => {
    send.mockRejectedValueOnce(
      Object.assign(new Error('private SMTP response'), {
        code: 'ECONNREFUSED',
      }),
    );
    await forgot(email, 'en').expect(200, generic);
    const failed = await state(id);
    expect(failed.passwordResetTokenHash).toBeNull();
    expect(failed.passwordResetRequestedAt).toBeNull();
    await forgot(email, 'en').expect(200, generic);
    expect(send).toHaveBeenCalledTimes(2);
    expect((await state(id)).passwordResetCodeHash).not.toBeNull();
  });

  it('restores a previous challenge on mail failure instead of losing it', async () => {
    await forgot(email, 'ru').expect(200);
    const previous = delivery;
    await expireCooldown(id);
    const before = await state(id);
    send.mockRejectedValueOnce(new Error('transport failure'));
    await forgot(email, 'en').expect(200, generic);
    const after = await state(id);
    expect(after.passwordResetTokenHash).toBe(before.passwordResetTokenHash);
    expect(after.passwordResetCodeHash).toBe(before.passwordResetCodeHash);
    expect(after.passwordResetTokenExpiresAt).toEqual(
      before.passwordResetTokenExpiresAt,
    );
    expect(after.passwordResetRequestedAt).toEqual(
      before.passwordResetRequestedAt,
    );
    await auth.verifyPasswordResetCode(email, previous.code);
  });

  it.each(['before resend', 'during delivery'])(
    'clears the previous challenge when it expires %s and the resend fails',
    async (expiry) => {
      await forgot(email, 'ru').expect(200);
      const previous = delivery;
      await expireCooldown(id);
      if (expiry === 'before resend') {
        await prisma.user.update({
          where: { id },
          data: {
            passwordResetTokenExpiresAt: new Date(Date.now() - 1),
            passwordResetAttempts: 2,
          },
        });
      }
      const before = await state(id);
      send.mockImplementationOnce(async () => {
        if (expiry === 'during delivery') {
          vi.useFakeTimers({ toFake: ['Date'] });
          vi.setSystemTime(before.passwordResetTokenExpiresAt!);
        }
        throw new Error('delivery failed');
      });
      await forgot(email, 'en').expect(200, generic);
      expect(await state(id)).toMatchObject({
        passwordResetTokenHash: null,
        passwordResetCodeHash: null,
        passwordResetTokenExpiresAt: null,
        passwordResetRequestedAt: null,
        passwordResetAttempts: 0,
        passwordResetLockedUntil: null,
      });
      await expect(
        auth.verifyPasswordResetCode(email, previous.code),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        auth.resetPassword({ token: token(previous) }, 'new-test-password'),
      ).rejects.toBeInstanceOf(BadRequestException);
      await forgot(email, 'en').expect(200, generic);
      expect(send).toHaveBeenCalledTimes(3);
      await auth.verifyPasswordResetCode(email, delivery.code);
      expect(
        (await state(id)).passwordResetTokenExpiresAt!.getTime(),
      ).toBeGreaterThan(Date.now());
    },
  );

  it.each(['reset', 'fifth failure'] as const)(
    'keeps the correct state when %s wins the reset/fifth-failure race',
    async (winner) => {
      await forgot(email, 'en').expect(200);
      const current = delivery;
      const wrong = current.code === '00000000' ? '11111111' : '00000000';
      await prisma.user.update({
        where: { id },
        data: { passwordResetAttempts: 4 },
      });
      const session = await prisma.refreshToken.create({
        data: {
          userId: id,
          tokenHash: randomUUID(),
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
      const started = deferred();
      const release = deferred();
      const operations = auth as unknown as ResetCodeOperations;
      let pending: Promise<unknown> | undefined;
      try {
        if (winner === 'reset') {
          const original = operations.recordInvalidResetCode.bind(auth);
          vi.spyOn(operations, 'recordInvalidResetCode').mockImplementation(
            async (...args) => {
              started.resolve();
              await release.promise;
              return original(...args);
            },
          );
          pending = auth
            .verifyPasswordResetCode(email, wrong)
            .catch((error) => error);
          await started.promise;
          await auth.resetPassword(
            { email, code: current.code },
            'winning-password',
          );
          release.resolve();
          expect(await pending).toBeInstanceOf(BadRequestException);
          const after = await state(id);
          expect(after.authVersion).toBe(1);
          expect(after.passwordResetAttempts).toBe(0);
          expect(
            await bcrypt.compare('winning-password', after.password!),
          ).toBe(true);
          expect(
            (
              await prisma.refreshToken.findUniqueOrThrow({
                where: { id: session.id },
              })
            ).revokedAt,
          ).not.toBeNull();
        } else {
          const original = operations.getValidPasswordResetCode.bind(auth);
          vi.spyOn(operations, 'getValidPasswordResetCode').mockImplementation(
            async (...args) => {
              const result = await original(...args);
              started.resolve();
              await release.promise;
              return result;
            },
          );
          pending = auth
            .resetPassword({ email, code: current.code }, 'losing-password')
            .catch((error) => error);
          await started.promise;
          await expect(
            auth.verifyPasswordResetCode(email, wrong),
          ).rejects.toBeInstanceOf(BadRequestException);
          release.resolve();
          expect(await pending).toBeInstanceOf(BadRequestException);
          const after = await state(id);
          expect(after.authVersion).toBe(0);
          expect(after.password).toBe('unused-test-hash');
          expect(after.passwordResetAttempts).toBe(5);
          expect(
            (
              await prisma.refreshToken.findUniqueOrThrow({
                where: { id: session.id },
              })
            ).revokedAt,
          ).toBeNull();
        }
        expect(await state(id)).toMatchObject({
          passwordResetTokenHash: null,
          passwordResetCodeHash: null,
          passwordResetTokenExpiresAt: null,
        });
      } finally {
        release.resolve();
        await pending;
      }
    },
  );

  it('does not restore a failed issuance over a newer challenge', async () => {
    const started = deferred();
    const release = deferred();
    send.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      throw new Error('delayed mail failure');
    });
    const first = auth.requestPasswordReset(email, 'ru');
    await started.promise;
    try {
      await expireCooldown(id);
      await forgot(email, 'en').expect(200);
      const latest = await state(id);
      release.resolve();
      await first;
      expect((await state(id)).passwordResetTokenHash).toBe(
        latest.passwordResetTokenHash,
      );
      await auth.verifyPasswordResetCode(email, delivery.code);
    } finally {
      release.resolve();
      await first;
    }
  });

  it('does not restore credentials after a password reset completed while SMTP was pending', async () => {
    const started = deferred();
    const release = deferred();
    send.mockImplementationOnce(
      async (email: string, url: string, code: string, locale: string) => {
        delivery = { email, url, code, locale };
        started.resolve();
        await release.promise;
        throw new Error('delivery acknowledgement lost');
      },
    );
    const pending = auth.requestPasswordReset(email, 'ru');
    await started.promise;
    try {
      await auth.resetPassword({ token: token(delivery) }, 'new-test-password');
      release.resolve();
      await pending;
      const after = await state(id);
      expect(after.authVersion).toBe(1);
      expect(after.passwordResetTokenHash).toBeNull();
      expect(after.passwordResetCodeHash).toBeNull();
    } finally {
      release.resolve();
      await pending;
    }
  });

  it('ignores legacy account locks when issuing a new challenge', async () => {
    await prisma.user.update({
      where: { id },
      data: {
        passwordResetLockedUntil: new Date(Date.now() + 3_600_000),
        passwordResetAttempts: 5,
      },
    });
    await forgot(email, 'ru').expect(200, generic);
    expect(send).toHaveBeenCalledOnce();
    expect((await state(id)).passwordResetLockedUntil).toBeNull();
    await auth.verifyPasswordResetCode(email, delivery.code);
  });
});
