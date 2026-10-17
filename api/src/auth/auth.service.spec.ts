import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';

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
    signAsync: vi.fn(),
    verifyAsync: vi.fn(),
  };
  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
    );
  });

  it('hashes registration passwords and always assigns USER', async () => {
    usersService.create.mockImplementation(async (data) => ({
      id: 'user-id',
      email: data.email,
      username: data.username,
      role: data.role,
    }));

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
    expect(await bcrypt.compare('correct horse battery', savedUser.password)).toBe(true);
    expect(result).not.toHaveProperty('password');
  });

  it('uses distinct bcrypt salts for separate password hashes', async () => {
    const first = await bcrypt.hash('same password', 10);
    const second = await bcrypt.hash('same password', 10);

    expect(first).not.toBe(second);
    expect(await bcrypt.compare('same password', first)).toBe(true);
    expect(await bcrypt.compare('same password', second)).toBe(true);
  });

  it('returns tokens without the password hash after successful login', async () => {
    const password = 'correct horse battery';
    usersService.findByEmail.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      password: await bcrypt.hash(password, 10),
      role: Role.USER,
    });
    usersService.findPublicById.mockResolvedValue({ id: 'user-id', email: 'person@example.com' });
    jwtService.sign.mockReturnValue('access-token');
    jwtService.signAsync.mockResolvedValue('refresh-token');

    const result = await service.login({ email: ' PERSON@EXAMPLE.COM ' }, password);

    expect(usersService.findByEmail).toHaveBeenCalledWith('person@example.com');
    expect(result).toEqual({
      accessToken: 'access-token',
      tokenType: 'Bearer',
      refreshToken: 'refresh-token',
      user: { id: 'user-id', email: 'person@example.com' },
    });
    expect(result).not.toHaveProperty('user.password');
  });

  it('rejects a refresh token with the wrong purpose', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-id', tokenUse: 'access' });

    await expect(service.refresh('wrong-purpose-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(usersService.findAuthIdentity).not.toHaveBeenCalled();
  });
});
