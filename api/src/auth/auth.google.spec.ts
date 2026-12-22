import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import bcrypt from 'bcrypt';

describe('AuthService Google sign-in', () => {
  const userModel = {
    findUnique: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  };

  const prismaService = {
    user: userModel,
    refreshToken: {
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const usersService = {
    findByEmail: vi.fn(),
    findByUsername: vi.fn(),
    findPublicById: vi.fn(),
  };

  const jwtService = {
    sign: vi.fn(),
  };

  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret-for-google-tests');
    vi.stubEnv('JWT_REFRESH_EXPIRES_IN', '7d');
    vi.stubEnv('BCRYPT_SALT_ROUNDS', '10');

    jwtService.sign.mockReturnValue('access-token');
    prismaService.refreshToken.create.mockResolvedValue({
      id: 'refresh-token-id',
    });
    usersService.findPublicById.mockResolvedValue({ id: 'user-id' });

    prismaService.$transaction.mockImplementation((callback) =>
      callback(prismaService),
    );

    prismaService.refreshToken.updateMany.mockResolvedValue({
      count: 1,
    });

    service = new AuthService(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
      prismaService as unknown as PrismaService,
      {} as never,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates a USER account and starts the regular session', async () => {
    userModel.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    userModel.create.mockResolvedValue({
      id: 'user-id',
      role: Role.USER,
      authVersion: 0,
    });

    const result = await service.loginWithGoogle({
      googleId: 'google-sub-123',
      email: 'person@gmail.com',
      emailTrusted: true,
      displayName: 'Person Example',
    });

    expect(userModel.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'person@gmail.com',
        username: expect.stringMatching(/^google_[a-f0-9]{24}$/),
        displayName: 'Person Example',
        password: null,
        googleId: 'google-sub-123',
        role: Role.USER,
      }),
      select: {
        id: true,
        role: true,
        authVersion: true,
      },
    });
    expect(result).toEqual({
      accessToken: 'access-token',
      tokenType: 'Bearer',
      refreshToken: expect.any(String),
      user: { id: 'user-id' },
    });
  });

  it('links a trusted Google identity only with a valid password', async () => {
    const password = 'existing-password';
    const passwordHash = await bcrypt.hash(password, 10);

    userModel.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'existing-user-id',
      role: Role.USER,
      googleId: null,
      password: passwordHash,
      authVersion: 0,
    });

    userModel.updateMany.mockResolvedValue({ count: 1 });

    await service.loginWithGoogle(
      {
        googleId: 'google-sub-123',
        email: 'person@gmail.com',
        emailTrusted: true,
        displayName: 'Person Example',
      },
      password,
    );

    expect(userModel.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'existing-user-id',
        role: Role.USER,
        googleId: null,
        password: passwordHash,
        authVersion: 0,
      },
      data: {
        googleId: 'google-sub-123',
        authVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetCodeHash: null,
        passwordResetTokenExpiresAt: null,
        passwordResetRequestedAt: null,
        passwordResetAttempts: 0,
        passwordResetLockedUntil: null,
      },
    });

    expect(prismaService.refreshToken.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'existing-user-id',
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });

    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        authVersion: 1,
      }),
    );
  });

  it.each([
    [undefined, 'GOOGLE_LINK_PASSWORD_REQUIRED'],
    ['wrong-password', 'GOOGLE_LINK_PASSWORD_INVALID'],
    ['x'.repeat(73), 'GOOGLE_LINK_PASSWORD_INVALID'],
  ])(
    'rejects trusted Google linking without a valid password (%#)',
    async (password, code) => {
      const passwordHash = await bcrypt.hash('existing-password', 10);

      userModel.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'existing-user-id',
        role: Role.USER,
        googleId: null,
        password: passwordHash,
        authVersion: 0,
      });

      await expect(
        service.loginWithGoogle(
          {
            googleId: 'google-sub-123',
            email: 'person@gmail.com',
            emailTrusted: true,
            displayName: 'Person Example',
          },
          password,
        ),
      ).rejects.toSatisfy(
        (error: unknown) =>
          error instanceof UnauthorizedException &&
          error.message === 'Google sign-in failed' &&
          (error.getResponse() as { code?: string }).code === code,
      );

      expect(userModel.updateMany).not.toHaveBeenCalled();
      expect(prismaService.refreshToken.create).not.toHaveBeenCalled();
    },
  );

  it('gives no reason when the account is linked to another Google account', async () => {
    userModel.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'existing-user-id',
      role: Role.USER,
      googleId: 'another-google-sub',
      password: 'stored-password-hash',
      authVersion: 0,
    });

    const error = await service
      .loginWithGoogle(
        {
          googleId: 'google-sub-123',
          email: 'person@gmail.com',
          emailTrusted: true,
          displayName: null,
        },
        'any-password',
      )
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).not.toHaveProperty(
      'code',
    );
  });

  it('requires the existing password before linking an untrusted email', async () => {
    userModel.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'existing-user-id',
      role: Role.USER,
      googleId: null,
      password: 'stored-password-hash',
    });

    await expect(
      service.loginWithGoogle({
        googleId: 'google-sub-123',
        email: 'person@example.com',
        emailTrusted: false,
        displayName: 'Person Example',
      }),
    ).rejects.toThrow('Google sign-in failed');

    expect(userModel.updateMany).not.toHaveBeenCalled();
    expect(prismaService.refreshToken.create).not.toHaveBeenCalled();
  });

  it('requires the existing password when an email conflict is found after account creation', async () => {
    const emailConflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3' },
    );

    userModel.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'raced-user-id',
        role: Role.USER,
        googleId: null,
        password: 'stored-password-hash',
      });

    userModel.create.mockRejectedValueOnce(emailConflict);

    await expect(
      service.loginWithGoogle({
        googleId: 'google-sub-123',
        email: 'person@gmail.com',
        emailTrusted: true,
        displayName: 'Person Example',
      }),
    ).rejects.toThrow('Google sign-in failed');

    expect(userModel.updateMany).not.toHaveBeenCalled();
    expect(prismaService.refreshToken.create).not.toHaveBeenCalled();
  });

  it('refuses Google sign-in for staff accounts', async () => {
    userModel.findUnique.mockResolvedValueOnce({
      id: 'admin-id',
      role: Role.ADMIN,
    });

    await expect(
      service.loginWithGoogle({
        googleId: 'google-sub-123',
        email: 'admin@example.com',
        emailTrusted: false,
        displayName: 'Admin',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prismaService.refreshToken.create).not.toHaveBeenCalled();
  });

  it('retries with another username when a generated username conflicts', async () => {
    const usernameConflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3' },
    );

    userModel.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    userModel.create
      .mockRejectedValueOnce(usernameConflict)
      .mockResolvedValueOnce({
        id: 'user-id',
        role: Role.USER,
        authVersion: 0,
      });

    await service.loginWithGoogle({
      googleId: 'google-sub-123',
      email: 'person@gmail.com',
      emailTrusted: true,
      displayName: 'Person Example',
    });

    expect(userModel.create).toHaveBeenCalledTimes(2);

    const firstUsername = userModel.create.mock.calls[0][0].data.username;
    const secondUsername = userModel.create.mock.calls[1][0].data.username;

    expect(firstUsername).not.toBe(secondUsername);
  });

  it.each([
    null,
    {
      id: 'google-user-id',
      password: null,
      role: Role.USER,
      authVersion: 0,
    },
  ])('returns a generic password login error', async (user) => {
    usersService.findByEmail.mockResolvedValue(user);

    await expect(
      service.login({ email: 'person@example.com' }, 'some-password'),
    ).rejects.toThrow('Invalid email/username or password');

    expect(prismaService.refreshToken.create).not.toHaveBeenCalled();
  });
});
