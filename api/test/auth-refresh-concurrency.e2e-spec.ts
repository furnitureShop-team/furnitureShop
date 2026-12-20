import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../src/auth/auth.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { randomUUID } from 'node:crypto';

type RefreshTokenFactory = {
  createRefreshToken(
    userId: string,
  ): Promise<{ id: string; rawToken: string; expiresAt: Date }>;
};

type RefreshResult = Awaited<ReturnType<AuthService['refresh']>>;

describe('refresh token concurrency in PostgreSQL', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;
  let authService: AuthService;
  let userId: string | null = null;

  beforeAll(async () => {
    testingModule = await Test.createTestingModule({
      imports: [AuthModule],
    }).compile();

    await testingModule.init();

    prisma = testingModule.get(PrismaService);
    authService = testingModule.get(AuthService);
  });

  afterEach(async () => {
    if (userId) {
      await prisma.refreshToken.deleteMany({
        where: { userId },
      });

      await prisma.user.deleteMany({
        where: { id: userId },
      });

      userId = null;
    }
  });

  afterAll(async () => {
    await testingModule?.close();
  });

  it('allows only one rotation and revokes all sessions after token reuse', async () => {
    const suffix = randomUUID();

    const user = await prisma.user.create({
      data: {
        email: `task-159-${suffix}@example.test`,
        username: `task-159-${suffix}`,
        password: 'integration-test-only',
        role: Role.USER,
      },
    });

    userId = user.id;

    const tokenFactory = authService as unknown as RefreshTokenFactory;

    const originalToken = await tokenFactory.createRefreshToken(user.id);
    const anotherSession = await tokenFactory.createRefreshToken(user.id);

    const results = await Promise.allSettled([
      authService.refresh(originalToken.rawToken),
      authService.refresh(originalToken.rawToken),
    ]);

    const successful = results.filter(
      (result): result is PromiseFulfilledResult<RefreshResult> =>
        result.status === 'fulfilled',
    );

    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(successful[0].value.refreshToken).toBeTruthy();

    expect(rejected[0].reason).toBeInstanceOf(UnauthorizedException);
    expect(rejected[0].reason.getStatus()).toBe(401);
    expect(rejected[0].reason.message).toContain(
      'Token reuse detected. All sessions revoked.',
    );

    const storedOriginal = await prisma.refreshToken.findUnique({
      where: { id: originalToken.id },
    });

    expect(storedOriginal?.revokedAt).not.toBeNull();
    expect(storedOriginal?.replacedBy).toBeTruthy();

    const replacement = storedOriginal?.replacedBy
      ? await prisma.refreshToken.findUnique({
          where: { id: storedOriginal.replacedBy },
        })
      : null;

    expect(replacement).not.toBeNull();

    const allSessions = await prisma.refreshToken.findMany({
      where: { userId: user.id },
    });

    expect(allSessions).toHaveLength(3);
    expect(allSessions.every((token) => token.revokedAt !== null)).toBe(true);

    expect(allSessions.some((token) => token.id === anotherSession.id)).toBe(
      true,
    );
  });
});
