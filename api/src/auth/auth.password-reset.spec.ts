import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { PasswordResetEmailService } from './password-reset-email.service.js';

describe('AuthService password recovery', () => {
  const usersService = {
    findByEmail: vi.fn(),
    findPublicById: vi.fn(),
  };
  const jwtService = { sign: vi.fn() };
  const transaction = {
    user: { updateMany: vi.fn() },
    refreshToken: { updateMany: vi.fn() },
  };
  const prismaService = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
    refreshToken: { create: vi.fn() },
  };
  const emailService = { sendPasswordResetEmail: vi.fn() };
  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('JWT_REFRESH_SECRET', 'test-jwt-refresh-secret');
    prismaService.$transaction.mockImplementation((callback) =>
      callback(transaction),
    );
    service = new AuthService(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
      prismaService as unknown as PrismaService,
      emailService as unknown as PasswordResetEmailService,
    );
  });

  afterEach(() => vi.unstubAllEnvs());

  it('returns the same generic response for a registered email and sends a hashed, short-lived token', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });

    const startedAt = Date.now();
    const response = await service.requestPasswordReset(
      ' PERSON@EXAMPLE.COM ',
      'ky-KG,ru;q=0.8',
    );

    expect(response).toEqual({
      message:
        'If an account exists for this email address, we’ve sent reset instructions.',
    });
    expect(prismaService.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'person@example.com' },
      select: { id: true, email: true },
    });
    const savedToken = prismaService.user.update.mock.calls[0][0].data;
    expect(savedToken.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(
      savedToken.passwordResetTokenExpiresAt.getTime(),
    ).toBeGreaterThanOrEqual(startedAt + 10 * 60_000);
    expect(
      savedToken.passwordResetTokenExpiresAt.getTime(),
    ).toBeLessThanOrEqual(Date.now() + 10 * 60_000);

    const [sentEmail, resetUrl, locale] =
      emailService.sendPasswordResetEmail.mock.calls[0];
    expect(sentEmail).toBe('person@example.com');
    expect(locale).toBe('ky');
    const rawToken = new URL(resetUrl).searchParams.get('token');
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(createHash('sha256').update(rawToken!).digest('hex')).toBe(
      savedToken.passwordResetTokenHash,
    );
  });

  it('returns the same generic response and sends no email for an unknown address', async () => {
    prismaService.user.findUnique.mockResolvedValue(null);

    const response = await service.requestPasswordReset('unknown@example.com');

    expect(response).toEqual({
      message:
        'If an account exists for this email address, we’ve sent reset instructions.',
    });
    expect(prismaService.user.update).not.toHaveBeenCalled();
    expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('keeps the response generic when email delivery fails', async () => {
    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });
    emailService.sendPasswordResetEmail.mockRejectedValue(
      new Error('SMTP down'),
    );

    await expect(
      service.requestPasswordReset('person@example.com'),
    ).resolves.toEqual({
      message:
        'If an account exists for this email address, we’ve sent reset instructions.',
    });
  });

  it('changes the password once and revokes active sessions in the same transaction', async () => {
    const token = 'a'.repeat(64);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    prismaService.user.findFirst.mockResolvedValue({ id: 'user-id' });
    transaction.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.resetPassword(token, 'new-password')).resolves.toEqual(
      {
        message: 'Password has been reset successfully',
      },
    );

    expect(prismaService.user.findFirst).toHaveBeenCalledWith({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetTokenExpiresAt: { gt: expect.any(Date) },
      },
      select: { id: true },
    });
    const update = transaction.user.updateMany.mock.calls[0][0];
    expect(update.where).toMatchObject({
      id: 'user-id',
      passwordResetTokenHash: tokenHash,
    });
    expect(update.data.passwordResetTokenHash).toBeNull();
    expect(update.data.passwordResetTokenExpiresAt).toBeNull();
    expect(await bcrypt.compare('new-password', update.data.password)).toBe(
      true,
    );
    usersService.findByEmail.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      password: update.data.password,
      role: Role.USER,
    });
    usersService.findPublicById.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });
    jwtService.sign.mockReturnValue('access-token');
    prismaService.refreshToken.create.mockResolvedValue({ id: 'new-session' });

    await expect(
      service.login({ email: 'person@example.com' }, 'old-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      service.login({ email: 'person@example.com' }, 'new-password'),
    ).resolves.toMatchObject({
      accessToken: 'access-token',
      user: { id: 'user-id' },
    });
    expect(transaction.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prismaService.$transaction).toHaveBeenCalledOnce();
  });

  it('rejects expired or used links and cannot update the password twice', async () => {
    const token = 'b'.repeat(64);
    prismaService.user.findFirst.mockResolvedValue(null);

    await expect(
      service.resetPassword(token, 'new-password'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a link consumed by a concurrent reset before changing any session', async () => {
    const token = 'c'.repeat(64);
    prismaService.user.findFirst.mockResolvedValue({ id: 'user-id' });
    transaction.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.resetPassword(token, 'new-password'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});
