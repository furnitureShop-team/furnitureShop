import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import type { RegisterDto } from './dto/register.dto.js';
import { UsersService } from '../users/users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuthService {
  private readonly refreshSecret: string;
  private readonly refreshExpiresIn: string;
  private readonly saltRounds: number;

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
  ) {
    const refreshSecret = process.env.JWT_REFRESH_SECRET;
    if (!refreshSecret?.trim()) {
      throw new Error('JWT_REFRESH_SECRET is required');
    }
    this.refreshSecret = refreshSecret;
    this.refreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
    this.saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS || 12);

    if (
      !Number.isInteger(this.saltRounds) ||
      this.saltRounds < 10 ||
      this.saltRounds > 15
    ) {
      throw new Error(
        'BCRYPT_SALT_ROUNDS must be an integer between 10 and 15',
      );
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

    return this.generateTokenPair(user.id, user.role);
  }

  async login(
    identifier: { email?: string; username?: string },
    password: string,
  ) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException('Invalid email/username or password');
    }
    const user = identifier.email
      ? await this.usersService.findByEmail(
          identifier.email.trim().toLowerCase(),
        )
      : identifier.username
        ? await this.usersService.findByUsername(identifier.username.trim())
        : null;

    const validPassword = user
      ? await bcrypt.compare(password, user.password)
      : false;

    if (!user || !validPassword) {
      throw new UnauthorizedException('Invalid email/username or password');
    }

    return this.generateTokenPair(user.id, user.role);
  }

  async refresh(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashToken(rawRefreshToken);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (storedToken.revokedAt && storedToken.replacedBy) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: storedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException(
        'Token reuse detected. All sessions revoked.',
      );
    }

    if (storedToken.revokedAt || storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersService.findAuthIdentity(storedToken.userId);
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return this.generateTokenPair(user.id, user.role, storedToken.id);
  }

  async logout(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) return;

    const tokenHash = this.hashToken(rawRefreshToken);

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getCurrentUser(userId: string) {
    const user = await this.usersService.findPublicById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }

  private async generateTokenPair(
    userId: string,
    role: Role,
    oldTokenId?: string,
  ) {
    const accessTokenPayload = this.issueAccessToken(userId, role);
    const { rawToken, id: newTokenId } = await this.createRefreshToken(userId);

    if (oldTokenId) {
      await this.prisma.refreshToken.update({
        where: { id: oldTokenId },
        data: { revokedAt: new Date(), replacedBy: newTokenId },
      });
    }

    return {
      ...accessTokenPayload,
      refreshToken: rawToken,
      user: await this.usersService.findPublicById(userId),
    };
  }

  private async createRefreshToken(userId: string) {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    const expiresAt = new Date();
    const match = this.refreshExpiresIn.match(/^(\d+)(s|m|h|d)$/);
    if (match) {
      const value = Number(match[1]);
      const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[
        match[2] as 's' | 'm' | 'h' | 'd'
      ];
      expiresAt.setTime(expiresAt.getTime() + value * unit);
    } else {
      expiresAt.setDate(expiresAt.getDate() + 7);
    }

    const record = await this.prisma.refreshToken.create({
      data: { tokenHash, userId, expiresAt },
    });

    return { rawToken, expiresAt, id: record.id };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private issueAccessToken(userId: string, role: Role) {
    const accessToken = this.jwtService.sign({
      sub: userId,
      userId,
      role,
      tokenUse: 'access',
    });
    return { accessToken, tokenType: 'Bearer' as const };
  }
}
