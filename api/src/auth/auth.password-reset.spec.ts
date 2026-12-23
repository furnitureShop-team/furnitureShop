import { BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { createHash, createHmac } from 'node:crypto';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { PasswordResetEmailService } from './password-reset-email.service.js';

const REFRESH_SECRET = 'test-jwt-refresh-secret';
const GENERIC_RESPONSE = {
  message:
    'If an account exists for this email address, we’ve sent reset instructions.',
  resendAfterSeconds: 120,
};

describe('AuthService password recovery', () => {
  const usersService = {
    findByEmail: vi.fn(),
    findPublicById: vi.fn(),
  };
  const jwtService = { sign: vi.fn() };
  const transaction = {
    user: { updateMany: vi.fn(), findUnique: vi.fn() },
    refreshToken: { updateMany: vi.fn() },
  };
  const prismaService = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
    refreshToken: { create: vi.fn() },
  };
  const emailService = { sendPasswordResetEmail: vi.fn() };
  let service: AuthService;

  beforeEach(() => {
    vi.resetAllMocks();
    emailService.sendPasswordResetEmail.mockResolvedValue(undefined);
    vi.stubEnv('JWT_REFRESH_SECRET', REFRESH_SECRET);
    prismaService.$transaction.mockImplementation((callback) =>
      callback(transaction),
    );
    transaction.user.updateMany.mockResolvedValue({ count: 1 });
    transaction.user.findUnique.mockResolvedValue(null);
    transaction.refreshToken.updateMany.mockResolvedValue({ count: 0 });
    prismaService.user.updateMany.mockResolvedValue({ count: 1 });
    service = new AuthService(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
      prismaService as unknown as PrismaService,
      emailService as unknown as PasswordResetEmailService,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('sends a hashed link and eight-digit code that expire in two minutes', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      authVersion: 0,
    });

    const startedAt = Date.now();
    const response = await service.requestPasswordReset(
      ' PERSON@EXAMPLE.COM ',
      'ky',
    );

    expect(response).toEqual(GENERIC_RESPONSE);
    expect(prismaService.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'person@example.com' },
      select: expect.objectContaining({
        id: true,
        email: true,
        authVersion: true,
      }),
    });
    const reservation = prismaService.user.updateMany.mock.calls[0][0];
    expect(reservation.where.OR).toHaveLength(2);
    const saved = reservation.data;
    expect(saved.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.passwordResetCodeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.passwordResetAttempts).toBe(0);
    expect(saved.passwordResetRequestedAt).toBeInstanceOf(Date);
    expect(saved.passwordResetTokenExpiresAt.getTime()).toBeGreaterThanOrEqual(
      startedAt + 2 * 60_000,
    );
    expect(saved.passwordResetTokenExpiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 2 * 60_000,
    );

    const [sentEmail, resetUrl, code, locale] =
      emailService.sendPasswordResetEmail.mock.calls[0];
    expect(sentEmail).toBe('person@example.com');
    expect(locale).toBe('ky');
    expect(code).toMatch(/^\d{8}$/);
    expect(
      createHmac('sha256', REFRESH_SECRET)
        .update(`user-id:${code}`)
        .digest('hex'),
    ).toBe(saved.passwordResetCodeHash);
    const rawToken = new URL(resetUrl).searchParams.get('token');
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(createHash('sha256').update(rawToken!).digest('hex')).toBe(
      saved.passwordResetTokenHash,
    );
  });

  it('returns the same response and sends no email for an unknown address', async () => {
    prismaService.user.findUnique.mockResolvedValue(null);

    await expect(
      service.requestPasswordReset('unknown@example.com'),
    ).resolves.toEqual(GENERIC_RESPONSE);
    expect(prismaService.user.updateMany).not.toHaveBeenCalled();
    expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('enforces a two-minute resend cooldown on the server', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });
    prismaService.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.requestPasswordReset('person@example.com'),
    ).resolves.toEqual(GENERIC_RESPONSE);
    expect(prismaService.user.updateMany).toHaveBeenCalledOnce();
    expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('keeps the response generic if email delivery fails', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });
    const privateText =
      'person@example.com private-password private-code private-token';
    emailService.sendPasswordResetEmail.mockRejectedValue(
      Object.assign(new Error(privateText), {
        code: 'EAUTH',
        responseCode: 535,
        response: privateText,
      }),
    );
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    try {
      await expect(
        service.requestPasswordReset('person@example.com'),
      ).resolves.toEqual(GENERIC_RESPONSE);
      expect(log).toHaveBeenCalledExactlyOnceWith(
        'Password reset email delivery failed: EAUTH/535',
      );
      expect(prismaService.user.updateMany).toHaveBeenCalledTimes(2);
      const issued = prismaService.user.updateMany.mock.calls[0][0].data;
      expect(
        prismaService.user.updateMany.mock.calls[1][0].where,
      ).toMatchObject({
        passwordResetTokenHash: issued.passwordResetTokenHash,
        passwordResetCodeHash: issued.passwordResetCodeHash,
        passwordResetRequestedAt: issued.passwordResetRequestedAt,
        passwordResetAttempts: 0,
      });
    } finally {
      log.mockRestore();
    }
  });

  it.each([
    { expiresIn: -1, deliveryDelay: 0 },
    { expiresIn: 0, deliveryDelay: 0 },
    { expiresIn: 60_000, deliveryDelay: 60_000 },
  ])(
    'clears an expired previous challenge after delivery failure: %j',
    async ({ expiresIn, deliveryDelay }) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const now = Date.now();
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      prismaService.user.findUnique.mockResolvedValue({
        id: 'user-id',
        email: 'person@example.com',
        authVersion: 0,
        passwordResetTokenHash: 'previous-token-hash',
        passwordResetCodeHash: 'previous-code-hash',
        passwordResetTokenExpiresAt: new Date(now + expiresIn),
        passwordResetRequestedAt: new Date(now - 121_000),
        passwordResetAttempts: 2,
      });
      emailService.sendPasswordResetEmail.mockImplementationOnce(async () => {
        vi.setSystemTime(now + deliveryDelay);
        throw new Error('delivery failed');
      });
      expect(await service.requestPasswordReset('person@example.com')).toEqual(
        GENERIC_RESPONSE,
      );
      expect(prismaService.user.updateMany.mock.calls[1][0].data).toEqual({
        passwordResetTokenHash: null,
        passwordResetCodeHash: null,
        passwordResetTokenExpiresAt: null,
        passwordResetRequestedAt: null,
        passwordResetAttempts: 0,
        passwordResetLockedUntil: null,
      });
    },
  );

  it('resets with a valid email code and revokes active sessions', async () => {
    const code = '01234567';
    const codeHash = createHmac('sha256', REFRESH_SECRET)
      .update(`user-id:${code}`)
      .digest('hex');
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      passwordResetCodeHash: codeHash,
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      passwordResetAttempts: 0,
      passwordResetLockedUntil: null,
    });

    await expect(
      service.resetPassword(
        { email: ' PERSON@EXAMPLE.COM ', code },
        'new-password',
      ),
    ).resolves.toEqual({ message: 'Password has been reset successfully' });

    const update = transaction.user.updateMany.mock.calls[0][0];
    expect(update.where).toMatchObject({
      id: 'user-id',
      passwordResetCodeHash: codeHash,
    });
    expect(update.data.passwordResetCodeHash).toBeNull();
    expect(update.data.passwordResetTokenHash).toBeNull();
    expect(update.data.passwordResetAttempts).toBe(0);
    expect(update.data.googleId).toBeNull();
    expect(update.data.authVersion).toEqual({ increment: 1 });
    expect(await bcrypt.compare('new-password', update.data.password)).toBe(
      true,
    );
    expect(transaction.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('verifies the email code before showing the new-password form', async () => {
    const code = '01234567';
    const codeHash = createHmac('sha256', REFRESH_SECRET)
      .update(`user-id:${code}`)
      .digest('hex');
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      passwordResetCodeHash: codeHash,
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      passwordResetAttempts: 0,
      passwordResetLockedUntil: null,
    });

    await expect(
      service.verifyPasswordResetCode(' PERSON@EXAMPLE.COM ', code),
    ).resolves.toEqual({ message: 'Password reset code verified' });
    expect(prismaService.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'person@example.com' },
      select: expect.objectContaining({
        passwordResetCodeHash: true,
        passwordResetTokenExpiresAt: true,
      }),
    });
    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });

  it('invalidates the challenge after five wrong codes without locking the account', async () => {
    let attempts = 0;
    let invalidated = false;
    prismaService.user.findUnique.mockImplementation(async () => ({
      id: 'user-id',
      passwordResetCodeHash: invalidated ? null : 'stored-code-hash',
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      passwordResetAttempts: attempts,
    }));
    transaction.user.updateMany.mockImplementation(async ({ data }) => {
      if (data.passwordResetAttempts?.increment) attempts += 1;
      if (data.passwordResetCodeHash === null && attempts >= 5)
        invalidated = true;
      return { count: 1 };
    });
    for (let i = 0; i < 5; i++)
      await expect(
        service.verifyPasswordResetCode('person@example.com', '99999999'),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(attempts).toBe(5);
    expect(invalidated).toBe(true);
    const invalidation = transaction.user.updateMany.mock.calls.at(-1)![0];
    expect(invalidation.data).toMatchObject({
      passwordResetTokenHash: null,
      passwordResetCodeHash: null,
      passwordResetLockedUntil: null,
    });
  });

  it('rejects expired codes without counting them as guesses', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      passwordResetCodeHash: 'stored-code-hash',
      passwordResetTokenExpiresAt: new Date(Date.now() - 1),
      passwordResetAttempts: 0,
      passwordResetLockedUntil: null,
    });

    await expect(
      service.resetPassword(
        { email: 'person@example.com', code: '12345678' },
        'new-password',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });

  it('resets with the email link token and invalidates it after one use', async () => {
    const token = 'a'.repeat(64);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    prismaService.user.findFirst.mockResolvedValue({ id: 'user-id' });
    transaction.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.resetPassword({ token }, 'new-password'),
    ).resolves.toEqual({ message: 'Password has been reset successfully' });

    expect(prismaService.user.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        passwordResetTokenHash: tokenHash,
        passwordResetTokenExpiresAt: { gt: expect.any(Date) },
      }),
      select: { id: true },
    });
    expect(transaction.user.updateMany.mock.calls[0][0].data).toMatchObject({
      passwordResetTokenHash: null,
      passwordResetCodeHash: null,
      passwordResetTokenExpiresAt: null,
      passwordResetRequestedAt: null,
    });
  });

  it('rejects an exhausted challenge as invalid instead of imposing an account lock', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      passwordResetCodeHash: 'stored-code-hash',
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      passwordResetAttempts: 5,
      passwordResetLockedUntil: new Date(Date.now() + 60_000),
    });

    await expect(
      service.resetPassword(
        { email: 'person@example.com', code: '12345678' },
        'new-password',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });
});
