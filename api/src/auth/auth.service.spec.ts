import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('AuthService', () => {
  const usersService = {
    create: vi.fn(),
    findByEmail: vi.fn(),
    findByUsername: vi.fn(),
    findPublicById: vi.fn(),
    findAuthIdentity: vi.fn(),
  };

  const jwtService = {
    sign: vi.fn(),
  };

  const transactionClient = {
    refreshToken: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
  };

  const prismaService = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
    refreshToken: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
  };
  const passwordResetEmailService = {
    sendPasswordResetEmail: vi.fn(),
  };

  let service: AuthService;

  beforeEach(() => {
    vi.resetAllMocks();

    prismaService.$transaction.mockImplementation(
      async (
        callback: (transaction: typeof transactionClient) => Promise<unknown>,
      ) => callback(transactionClient),
    );
    vi.stubEnv('JWT_SECRET', 'test-jwt-secret-key-for-unit-tests');
    vi.stubEnv(
      'JWT_REFRESH_SECRET',
      'test-jwt-refresh-secret-key-for-unit-tests',
    );
    vi.stubEnv('JWT_ACCESS_EXPIRES_IN', '15m');
    vi.stubEnv('JWT_REFRESH_EXPIRES_IN', '7d');

    service = new AuthService(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
      prismaService as unknown as PrismaService,
      passwordResetEmailService as never,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('hashes registration passwords and always assigns USER', async () => {
    usersService.create.mockImplementation(async (data) => ({
      id: 'user-id',
      email: data.email,
      username: data.username,
      role: data.role,
    }));
    usersService.findPublicById.mockResolvedValue({ id: 'user-id' });
    prismaService.refreshToken.create.mockResolvedValue({ id: 'token-id' });

    const result = await service.register({
      email: '  PERSON@EXAMPLE.COM ',
      username: ' shopper ',
      password: 'correct horse battery',
    });

    const savedUser = usersService.create.mock.calls[0][0];
    expect(savedUser.email).toBe('person@example.com');
    expect(savedUser.username).toBe('shopper');
    expect(savedUser.role).toBe(Role.USER);
    expect(savedUser.password).not.toBe('correct horse battery');
    expect(
      await bcrypt.compare('correct horse battery', savedUser.password),
    ).toBe(true);
    expect(result).not.toHaveProperty('password');
  });

  it('returns tokens without the password hash after successful login', async () => {
    const password = 'correct horse battery';
    usersService.findByEmail.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      password: await bcrypt.hash(password, 10),
      role: Role.USER,
    });
    usersService.findPublicById.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
    });

    jwtService.sign.mockReturnValue('access-token');
    prismaService.refreshToken.create.mockResolvedValue({ id: 'token-id' });

    const result = await service.login(
      { email: ' PERSON@EXAMPLE.COM ' },
      password,
    );

    expect(usersService.findByEmail).toHaveBeenCalledWith('person@example.com');
    expect(result).toEqual({
      accessToken: 'access-token',
      tokenType: 'Bearer',
      refreshToken: expect.any(String),
      user: { id: 'user-id', email: 'person@example.com' },
    });
    expect(result).not.toHaveProperty('user.password');
  });

  describe('logout', () => {
    it('revokes multiple unique tokens in one database update', async () => {
      const firstToken = 'first-refresh-token';
      const secondToken = 'second-refresh-token';
      const firstTokenHash = createHash('sha256')
        .update(firstToken)
        .digest('hex');
      const secondTokenHash = createHash('sha256')
        .update(secondToken)
        .digest('hex');

      await service.logout([firstToken, secondToken, firstToken, '']);

      expect(prismaService.refreshToken.updateMany).toHaveBeenCalledTimes(1);
      expect(prismaService.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          tokenHash: { in: [firstTokenHash, secondTokenHash] },
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('skips the database update when the token list is empty', async () => {
      await service.logout([]);

      expect(prismaService.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    const rawToken = 'valid-token';
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    it('returns 401 if the token was revoked after logout', async () => {
      prismaService.refreshToken.findUnique.mockResolvedValue({
        id: '1',
        tokenHash,
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: new Date(),
        replacedBy: null,
      });

      await expect(service.refresh(rawToken)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      expect(prismaService.$transaction).not.toHaveBeenCalled();
    });

    it('revokes ALL user sessions on token reuse attack', async () => {
      prismaService.refreshToken.findUnique.mockResolvedValue({
        id: '1',
        tokenHash,
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: new Date(),
        replacedBy: 'new-token-id',
      });

      usersService.findAuthIdentity.mockResolvedValue({
        id: 'user-1',
        role: Role.USER,
      });

      transactionClient.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 });

      transactionClient.refreshToken.findUnique.mockResolvedValue({
        revokedAt: new Date(),
        replacedBy: 'new-token-id',
      });

      await expect(service.refresh(rawToken)).rejects.toThrow(
        'Token reuse detected. All sessions revoked.',
      );

      expect(transactionClient.refreshToken.updateMany).toHaveBeenNthCalledWith(
        1,
        {
          where: {
            id: '1',
            revokedAt: null,
          },
          data: {
            revokedAt: expect.any(Date),
          },
        },
      );

      expect(transactionClient.refreshToken.updateMany).toHaveBeenNthCalledWith(
        2,
        {
          where: {
            userId: 'user-1',
            revokedAt: null,
          },
          data: {
            revokedAt: expect.any(Date),
          },
        },
      );
    });

    it('issues a new token pair and rotates the old token', async () => {
      prismaService.refreshToken.findUnique.mockResolvedValue({
        id: 'old-token-id',
        tokenHash,
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: null,
        replacedBy: null,
      });

      usersService.findAuthIdentity.mockResolvedValue({
        id: 'user-1',
        role: Role.USER,
      });

      usersService.findPublicById.mockResolvedValue({
        id: 'user-1',
      });

      transactionClient.refreshToken.updateMany.mockResolvedValue({
        count: 1,
      });

      transactionClient.refreshToken.create.mockResolvedValue({
        id: 'new-token-id',
      });

      transactionClient.refreshToken.update.mockResolvedValue({
        id: 'old-token-id',
      });

      jwtService.sign.mockReturnValue('new-access-token');

      const result = await service.refresh(rawToken);

      expect(result.accessToken).toBe('new-access-token');
      expect(result.refreshToken).toEqual(expect.any(String));

      expect(transactionClient.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'old-token-id',
          revokedAt: null,
        },
        data: {
          revokedAt: expect.any(Date),
        },
      });

      expect(transactionClient.refreshToken.create).toHaveBeenCalledWith({
        data: {
          tokenHash: expect.any(String),
          userId: 'user-1',
          expiresAt: expect.any(Date),
        },
      });

      expect(transactionClient.refreshToken.update).toHaveBeenCalledWith({
        where: {
          id: 'old-token-id',
        },
        data: {
          replacedBy: 'new-token-id',
        },
      });
    });
  });
});
