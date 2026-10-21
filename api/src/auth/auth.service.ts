import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import type { StringValue } from 'ms';
import type { RegisterDto } from './dto/register.dto.js';
import { UsersService } from '../users/users.service.js';

type TokenPayload = {
  sub?: unknown;
  tokenUse?: unknown;
};

@Injectable()
export class AuthService {
  private readonly refreshSecret: string;
  private readonly refreshExpiresIn: string;
  private readonly saltRounds: number;

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {
    this.refreshSecret = process.env.JWT_REFRESH_SECRET || '';
    this.refreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
    this.saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS || 12);

    if (!Number.isInteger(this.saltRounds) || this.saltRounds < 10 || this.saltRounds > 15) {
      throw new Error('BCRYPT_SALT_ROUNDS must be an integer between 10 and 15');
    }
  }

  async register(dto: RegisterDto) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 bytes');
    }
    const email = dto.email.trim().toLowerCase();
    const password = await bcrypt.hash(dto.password, this.saltRounds);

    const user = await this.usersService.create({
      email,
      username: dto.username.trim(),
      password,
      displayName: dto.displayName?.trim(),
      role: Role.USER,
    });

    return {
      ...this.issueAccessToken(user.id, user.role),
      refreshToken: await this.issueRefreshToken(user.id),
      user: await this.usersService.findPublicById(user.id),
    };
  }

  async login(identifier: { email?: string; username?: string }, password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException('Invalid email/username or password');
    }
    const user = identifier.email
      ? await this.usersService.findByEmail(identifier.email.trim().toLowerCase())
      : identifier.username
        ? await this.usersService.findByUsername(identifier.username.trim())
        : null;
    const validPassword = user ? await bcrypt.compare(password, user.password) : false;

    if (!user || !validPassword) {
      throw new UnauthorizedException('Invalid email/username or password');
    }

    return {
      ...this.issueAccessToken(user.id, user.role),
      refreshToken: await this.issueRefreshToken(user.id),
      user: await this.usersService.findPublicById(user.id),
    };
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    let payload: TokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(refreshToken, {
        secret: this.refreshSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (payload.tokenUse !== 'refresh' || typeof payload.sub !== 'string' || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersService.findAuthIdentity(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return this.issueAccessToken(user.id, user.role);
  }

  async getCurrentUser(userId: string) {
    const user = await this.usersService.findPublicById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }

  private issueAccessToken(userId: string, role: Role) {
    const accessToken = this.jwtService.sign(
      { sub: userId, userId, role, tokenUse: 'access' },
    );
    return { accessToken, tokenType: 'Bearer' as const };
  }

  private issueRefreshToken(userId: string) {
    return this.jwtService.signAsync(
      { sub: userId, tokenUse: 'refresh' },
      {
        secret: this.refreshSecret,
        algorithm: 'HS256',
        expiresIn: this.refreshExpiresIn as StringValue,
      },
    );
  }
}
