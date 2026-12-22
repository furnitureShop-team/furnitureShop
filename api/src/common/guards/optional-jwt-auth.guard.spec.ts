import type { ExecutionContext } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthRequest } from '../../auth/types/auth-request.type.js';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard.js';

describe('OptionalJwtAuthGuard', () => {
  const jwtService = {
    verifyAsync: vi.fn(),
  };

  const prismaService = {
    user: {
      findUnique: vi.fn(),
    },
  };

  let guard: OptionalJwtAuthGuard;
  let request: AuthRequest;
  let context: ExecutionContext;

  beforeEach(() => {
    vi.clearAllMocks();

    request = {
      headers: {},
    } as AuthRequest;

    context = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;

    guard = new OptionalJwtAuthGuard(
      jwtService as unknown as JwtService,
      prismaService as unknown as PrismaService,
    );
  });

  it('allows requests without an authorization header', async () => {
    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
  });

  it('allows requests with an unsupported authorization format', async () => {
    request.headers.authorization = 'Basic some-token';

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(prismaService.user.findUnique).not.toHaveBeenCalled();
  });

  it('sets the authenticated user for a valid access token', async () => {
    const user = {
      id: 'user-1',
      role: Role.USER,
      authVersion: 0,
    };

    request.headers.authorization = 'Bearer access-token';

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) + 60,
      tokenUse: 'access',
      authVersion: 0,
    });

    prismaService.user.findUnique.mockResolvedValue(user);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('access-token');

    expect(prismaService.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: {
        id: true,
        role: true,
        authVersion: true,
      },
    });

    expect(request.user).toEqual({
      id: user.id,
      role: user.role,
    });
  });

  it('rejects an outdated access token version', async () => {
    request.headers.authorization = 'Bearer access-token';

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) + 60,
      tokenUse: 'access',
      authVersion: 0,
    });

    prismaService.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: Role.USER,
      authVersion: 1,
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user).toBeUndefined();
  });

  it.each([
    {
      description: 'a null payload',
      payload: null,
    },
    {
      description: 'a non-object payload',
      payload: 'invalid-payload',
    },
    {
      description: 'a non-string subject',
      payload: {
        sub: 123,
        exp: 2000000000,
        tokenUse: 'access',
      },
    },
    {
      description: 'an empty subject',
      payload: {
        sub: '   ',
        exp: 2000000000,
        tokenUse: 'access',
      },
    },
    {
      description: 'a missing expiration',
      payload: {
        sub: 'user-1',
        tokenUse: 'access',
      },
    },
    {
      description: 'a non-numeric expiration',
      payload: {
        sub: 'user-1',
        exp: '2000000000',
        tokenUse: 'access',
      },
    },
    {
      description: 'a non-finite expiration',
      payload: {
        sub: 'user-1',
        exp: Number.NaN,
        tokenUse: 'access',
      },
    },
    {
      description: 'a refresh token',
      payload: {
        sub: 'user-1',
        exp: 2000000000,
        tokenUse: 'refresh',
      },
    },
  ])('does not authenticate with $description', async ({ payload }) => {
    request.headers.authorization = 'Bearer some-token';

    jwtService.verifyAsync.mockResolvedValue(payload);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
  });

  it('allows public access when token verification fails', async () => {
    request.headers.authorization = 'Bearer invalid-token';

    jwtService.verifyAsync.mockRejectedValue(new Error('Invalid token'));

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
  });

  it('allows public access when the token user does not exist', async () => {
    request.headers.authorization = 'Bearer access-token';

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'missing-user',
      exp: Math.floor(Date.now() / 1000) + 60,
      tokenUse: 'access',
    });

    prismaService.user.findUnique.mockResolvedValue(null);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user).toBeUndefined();
  });
});
