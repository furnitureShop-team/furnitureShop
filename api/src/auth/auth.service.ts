import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash, createHmac, randomBytes, randomInt } from 'crypto';
import type { RegisterDto } from './dto/register.dto.js';
import { UsersService } from '../users/users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordResetEmailService } from './password-reset-email.service.js';
import type { GoogleIdentity } from './google-identity.service.js';

const PASSWORD_RESET_TTL_MS = 2 * 60 * 1000;
const PASSWORD_RESET_RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_LOCKOUT_MS = 60 * 60 * 1000;
const PASSWORD_RESET_RESEND_SECONDS = PASSWORD_RESET_RESEND_COOLDOWN_MS / 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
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

  async loginWithGoogle(identity: GoogleIdentity, password?: string) {
    const existingGoogleUser = await this.prisma.user.findUnique({
      where: { googleId: identity.googleId },
      select: { id: true, role: true },
    });

    if (existingGoogleUser) {
      this.ensureGoogleUserRole(existingGoogleUser.role);
      return this.generateTokenPair(
        existingGoogleUser.id,
        existingGoogleUser.role,
      );
    }

    const existingEmailUser = await this.prisma.user.findUnique({
      where: { email: identity.email },
      select: { id: true, role: true, googleId: true, password: true },
    });

    if (existingEmailUser) {
      return this.linkGoogleIdentity(existingEmailUser, identity, password);
    }

    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const username = `google_${randomBytes(12).toString('hex')}`;

      try {
        const user = await this.prisma.user.create({
          data: {
            email: identity.email,
            username,
            displayName: identity.displayName,
            password: null,
            googleId: identity.googleId,
            role: Role.USER,
          },
          select: { id: true, role: true },
        });

        return this.generateTokenPair(user.id, user.role);
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        ) {
          throw error;
        }

        const racedGoogleUser = await this.prisma.user.findUnique({
          where: { googleId: identity.googleId },
          select: { id: true, role: true },
        });

        if (racedGoogleUser) {
          this.ensureGoogleUserRole(racedGoogleUser.role);
          return this.generateTokenPair(
            racedGoogleUser.id,
            racedGoogleUser.role,
          );
        }

        const racedEmailUser = await this.prisma.user.findUnique({
          where: { email: identity.email },
          select: { id: true, role: true, googleId: true, password: true },
        });

        if (racedEmailUser) {
          return this.linkGoogleIdentity(racedEmailUser, identity, password);
        }

        if (attempt === maxAttempts - 1) {
          throw new ConflictException(
            'Could not generate a unique username for Google account',
          );
        }
      }
    }

    throw new ConflictException(
      'Could not generate a unique username for Google account',
    );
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

    if (user && !user.password) {
      throw new UnauthorizedException(
        'This account has no password. Sign in with Google or reset your password.',
      );
    }

    const validPassword = user
      ? await bcrypt.compare(password, user.password!)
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
      const now = new Date();
      const token = randomBytes(32).toString('hex');
      const tokenHash = this.hashToken(token);
      const code = randomInt(0, 100_000_000).toString().padStart(8, '0');
      const codeHash = this.hashResetCode(user.id, code);
      const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
      const cooldownExpiresAt = new Date(
        now.getTime() - PASSWORD_RESET_RESEND_COOLDOWN_MS,
      );

      const reservation = await this.prisma.user.updateMany({
        where: {
          id: user.id,
          AND: [
            {
              OR: [
                { passwordResetLockedUntil: null },
                { passwordResetLockedUntil: { lte: now } },
              ],
            },
            {
              OR: [
                { passwordResetRequestedAt: null },
                { passwordResetRequestedAt: { lte: cooldownExpiresAt } },
              ],
            },
          ],
        },
        data: {
          passwordResetTokenHash: tokenHash,
          passwordResetCodeHash: codeHash,
          passwordResetTokenExpiresAt: expiresAt,
          passwordResetRequestedAt: now,
          passwordResetAttempts: 0,
          passwordResetLockedUntil: null,
        },
      });

      if (reservation.count === 1) {
        try {
          const locale = this.getResetLocale(acceptLanguage);
          const resetUrl = this.buildPasswordResetUrl(token, locale);
          await this.passwordResetEmailService.sendPasswordResetEmail(
            user.email,
            resetUrl,
            code,
            locale,
          );
        } catch {
          this.logger.error('Password reset email delivery failed');
        }
      }
    }

    return {
      message: AuthService.PASSWORD_RESET_MESSAGE,
      resendAfterSeconds: PASSWORD_RESET_RESEND_SECONDS,
    };
  }

  async verifyPasswordResetCode(email: string, code: string) {
    await this.getValidPasswordResetCode(email, code);
    return { message: 'Password reset code verified' };
  }

  async resetPassword(
    credentials: { token?: string; email?: string; code?: string },
    password: string,
  ) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 bytes');
    }

    const hasToken = typeof credentials.token === 'string';
    const hasEmail = typeof credentials.email === 'string';
    const hasCode = typeof credentials.code === 'string';
    const hasCodeCredentials = hasEmail && hasCode;
    if (
      hasToken === hasCodeCredentials ||
      hasEmail !== hasCode ||
      (hasToken && (hasEmail || hasCode))
    ) {
      throw new BadRequestException('Provide a reset link or email and code');
    }

    const now = new Date();
    let userId: string;
    let credentialWhere:
      { passwordResetTokenHash: string } | { passwordResetCodeHash: string };

    if (hasToken && credentials.token) {
      const tokenHash = this.hashToken(credentials.token);
      const user = await this.prisma.user.findFirst({
        where: {
          passwordResetTokenHash: tokenHash,
          passwordResetTokenExpiresAt: { gt: now },
          OR: [
            { passwordResetLockedUntil: null },
            { passwordResetLockedUntil: { lte: now } },
          ],
        },
        select: { id: true },
      });

      if (!user) {
        throw new BadRequestException('Invalid or expired password reset link');
      }
      userId = user.id;
      credentialWhere = { passwordResetTokenHash: tokenHash };
    } else if (credentials.email && credentials.code) {
      const verified = await this.getValidPasswordResetCode(
        credentials.email,
        credentials.code,
      );
      userId = verified.userId;
      credentialWhere = { passwordResetCodeHash: verified.codeHash };
    } else {
      throw new BadRequestException('Provide a reset link or email and code');
    }

    const hashedPassword = await bcrypt.hash(password, this.saltRounds);
    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.user.updateMany({
        where: {
          id: userId,
          ...credentialWhere,
          passwordResetTokenExpiresAt: { gt: new Date() },
          OR: [
            { passwordResetLockedUntil: null },
            { passwordResetLockedUntil: { lte: new Date() } },
          ],
        },
        data: {
          password: hashedPassword,
          passwordResetTokenHash: null,
          passwordResetCodeHash: null,
          passwordResetTokenExpiresAt: null,
          passwordResetRequestedAt: null,
          passwordResetAttempts: 0,
          passwordResetLockedUntil: null,
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset code');
      }

      await transaction.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return { message: 'Password has been reset successfully' };
  }

  private async getValidPasswordResetCode(email: string, code: string) {
    const now = new Date();
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: {
        id: true,
        passwordResetCodeHash: true,
        passwordResetTokenExpiresAt: true,
        passwordResetAttempts: true,
        passwordResetLockedUntil: true,
      },
    });

    if (user?.passwordResetLockedUntil && user.passwordResetLockedUntil > now) {
      throw new HttpException(
        'Password recovery is locked. Try again in one hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (
      !user ||
      !user.passwordResetCodeHash ||
      !user.passwordResetTokenExpiresAt ||
      user.passwordResetTokenExpiresAt <= now
    ) {
      throw new BadRequestException('Invalid or expired password reset code');
    }

    const codeHash = this.hashResetCode(user.id, code);
    if (codeHash !== user.passwordResetCodeHash) {
      const isLocked = await this.recordInvalidResetCode(
        user.id,
        user.passwordResetCodeHash,
        now,
      );
      if (isLocked) {
        throw new HttpException(
          'Password recovery is locked. Try again in one hour.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException('Invalid or expired password reset code');
    }

    return { userId: user.id, codeHash };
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

    if (storedToken.revokedAt && !storedToken.replacedBy) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (!storedToken.revokedAt && storedToken.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const user = await this.usersService.findAuthIdentity(storedToken.userId);

    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const now = new Date();

    const newRefreshToken = await this.prisma.$transaction(
      async (transaction) => {
        const revoked = await transaction.refreshToken.updateMany({
          where: {
            id: storedToken.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
          },
        });

        if (revoked.count === 0) {
          const currentToken = await transaction.refreshToken.findUnique({
            where: { id: storedToken.id },
            select: {
              revokedAt: true,
              replacedBy: true,
            },
          });

          if (currentToken?.revokedAt && currentToken.replacedBy) {
            await transaction.refreshToken.updateMany({
              where: {
                userId: storedToken.userId,
                revokedAt: null,
              },
              data: {
                revokedAt: now,
              },
            });

            return { status: 'reuse' as const, rawToken: null };
          }

          return { status: 'invalid' as const, rawToken: null };
        }

        const newToken = await this.createRefreshToken(
          storedToken.userId,
          transaction,
        );

        await transaction.refreshToken.update({
          where: { id: storedToken.id },
          data: { replacedBy: newToken.id },
        });

        return {
          status: 'rotated' as const,
          rawToken: newToken.rawToken,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );

    if (newRefreshToken.status === 'reuse') {
      throw new UnauthorizedException(
        'Token reuse detected. All sessions revoked.',
      );
    }

    if (newRefreshToken.status === 'invalid') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return {
      ...this.issueAccessToken(user.id, user.role),
      refreshToken: newRefreshToken.rawToken,
      user: await this.usersService.findPublicById(user.id),
    };
  }

  async logout(rawRefreshTokens: readonly string[]) {
    const tokenHashes = [
      ...new Set(
        rawRefreshTokens.filter(Boolean).map((token) => this.hashToken(token)),
      ),
    ];

    if (tokenHashes.length === 0) return;

    const now = new Date();

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: { in: tokenHashes },
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
  }

  async getCurrentUser(userId: string) {
    const user = await this.usersService.findPublicById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }

  private async generateTokenPair(userId: string, role: Role) {
    const accessTokenPayload = this.issueAccessToken(userId, role);
    const { rawToken } = await this.createRefreshToken(userId);

    return {
      ...accessTokenPayload,
      refreshToken: rawToken,
      user: await this.usersService.findPublicById(userId),
    };
  }

  private async createRefreshToken(
    userId: string,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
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

    const record = await transaction.refreshToken.create({
      data: { tokenHash, userId, expiresAt },
    });

    return { rawToken, expiresAt, id: record.id };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashResetCode(userId: string, code: string): string {
    return createHmac('sha256', this.refreshSecret)
      .update(`${userId}:${code}`)
      .digest('hex');
  }

  private recordInvalidResetCode(
    userId: string,
    codeHash: string,
    now: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.user.updateMany({
        where: {
          id: userId,
          passwordResetCodeHash: codeHash,
          passwordResetTokenExpiresAt: { gt: now },
          passwordResetAttempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
          OR: [
            { passwordResetLockedUntil: null },
            { passwordResetLockedUntil: { lte: now } },
          ],
        },
        data: { passwordResetAttempts: { increment: 1 } },
      });

      const state = await transaction.user.findUnique({
        where: { id: userId },
        select: {
          passwordResetCodeHash: true,
          passwordResetAttempts: true,
          passwordResetLockedUntil: true,
        },
      });

      if (!state || state.passwordResetCodeHash !== codeHash) return false;
      if (
        state.passwordResetLockedUntil &&
        state.passwordResetLockedUntil > now
      ) {
        return true;
      }
      if (state.passwordResetAttempts < PASSWORD_RESET_MAX_ATTEMPTS) {
        return false;
      }

      const lockedUntil = new Date(now.getTime() + PASSWORD_RESET_LOCKOUT_MS);
      const lock = await transaction.user.updateMany({
        where: {
          id: userId,
          passwordResetCodeHash: codeHash,
          passwordResetAttempts: { gte: PASSWORD_RESET_MAX_ATTEMPTS },
          OR: [
            { passwordResetLockedUntil: null },
            { passwordResetLockedUntil: { lte: now } },
          ],
        },
        data: {
          passwordResetLockedUntil: lockedUntil,
          passwordResetTokenHash: null,
          passwordResetCodeHash: null,
          passwordResetTokenExpiresAt: null,
        },
      });
      return lock.count === 1;
    });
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

  private async linkGoogleIdentity(
    user: {
      id: string;
      role: Role;
      googleId: string | null;
      password: string | null;
    },
    identity: GoogleIdentity,
    password?: string,
  ) {
    this.ensureGoogleUserRole(user.role);

    if (user.googleId && user.googleId !== identity.googleId) {
      throw new UnauthorizedException(
        'This account is linked to another Google account',
      );
    }

    if (!user.googleId) {
      if (!identity.emailTrusted) {
        const passwordMatches =
          password &&
          Buffer.byteLength(password, 'utf8') <= 72 &&
          user.password &&
          (await bcrypt.compare(password, user.password));

        if (!passwordMatches) {
          throw new UnauthorizedException(
            'A valid account password is required to link this Google account',
          );
        }
      }

      const result = await this.prisma.user.updateMany({
        where: {
          id: user.id,
          role: Role.USER,
          googleId: null,
        },
        data: { googleId: identity.googleId },
      });

      if (result.count !== 1) {
        const linkedGoogleUser = await this.prisma.user.findUnique({
          where: { googleId: identity.googleId },
          select: { id: true, role: true },
        });

        if (!linkedGoogleUser || linkedGoogleUser.id !== user.id) {
          throw new UnauthorizedException(
            'This account is linked to another Google account',
          );
        }

        this.ensureGoogleUserRole(linkedGoogleUser.role);
      }
    }

    return this.generateTokenPair(user.id, user.role);
  }

  private ensureGoogleUserRole(role: Role): void {
    if (role !== Role.USER) {
      throw new UnauthorizedException(
        'Google sign-in is available only for customer accounts',
      );
    }
  }
}
