import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import type { RegisterDto } from './dto/register.dto.js';
import { UsersService } from '../users/users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordResetEmailService } from './password-reset-email.service.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private static readonly PASSWORD_RESET_TTL_MS = 10 * 60 * 1000;
  private static readonly PASSWORD_RESET_MESSAGE =
    'If an account exists for this email address, we’ve sent reset instructions.';
  private readonly refreshSecret: string;
  private readonly refreshExpiresIn: string;
  private readonly saltRounds: number;

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    private readonly passwordResetEmailService: PasswordResetEmailService,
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

  async requestPasswordReset(email: string, acceptLanguage?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true },
    });

    if (user) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = this.hashToken(token);
      const expiresAt = new Date(
        Date.now() + AuthService.PASSWORD_RESET_TTL_MS,
      );

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: tokenHash,
          passwordResetTokenExpiresAt: expiresAt,
        },
      });

      try {
        const locale = this.getResetLocale(acceptLanguage);
        const resetUrl = this.buildPasswordResetUrl(token, locale);
        await this.passwordResetEmailService.sendPasswordResetEmail(
          user.email,
          resetUrl,
          locale,
        );
      } catch {
        this.logger.error('Password reset email delivery failed');
      }
    }

    return { message: AuthService.PASSWORD_RESET_MESSAGE };
  }

  async resetPassword(token: string, password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 bytes');
    }

    const tokenHash = this.hashToken(token);
    const now = new Date();
    const user = await this.prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetTokenExpiresAt: { gt: now },
      },
      select: { id: true },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired password reset link');
    }

    const hashedPassword = await bcrypt.hash(password, this.saltRounds);
    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.user.updateMany({
        where: {
          id: user.id,
          passwordResetTokenHash: tokenHash,
          passwordResetTokenExpiresAt: { gt: new Date() },
        },
        data: {
          password: hashedPassword,
          passwordResetTokenHash: null,
          passwordResetTokenExpiresAt: null,
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset link');
      }

      await transaction.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return { message: 'Password has been reset successfully' };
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

  private getResetLocale(acceptLanguage?: string): 'ru' | 'ky' | 'en' {
    const requestedLocale = acceptLanguage
      ?.split(',')[0]
      ?.split('-')[0]
      ?.trim()
      .toLowerCase();
    return requestedLocale === 'ru' ||
      requestedLocale === 'ky' ||
      requestedLocale === 'en'
      ? requestedLocale
      : 'ru';
  }

  private buildPasswordResetUrl(token: string, locale: string): string {
    const configuredBaseUrl = process.env.FRONTEND_BASE_URL;
    const baseUrl =
      configuredBaseUrl ||
      (process.env.NODE_ENV === 'production'
        ? undefined
        : 'http://localhost:3000');

    if (!baseUrl) {
      throw new Error('FRONTEND_BASE_URL must be configured');
    }

    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new Error('FRONTEND_BASE_URL must be a valid HTTP(S) URL');
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      throw new Error('FRONTEND_BASE_URL must be an HTTP(S) origin');
    }

    url.pathname = `/${locale}/reset-password`;
    url.searchParams.set('token', token);
    return url.toString();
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
