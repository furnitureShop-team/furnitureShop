import {
  BadRequestException,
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
import { describePasswordResetMailFailure } from './password-reset-email.config.js';
import type { GoogleIdentity } from './google-identity.service.js';

const PASSWORD_RESET_TTL_MS = 2 * 60 * 1000;
const PASSWORD_RESET_RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_RESEND_SECONDS = PASSWORD_RESET_RESEND_COOLDOWN_MS / 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private static readonly PASSWORD_RESET_MESSAGE =
    'If an account exists for this email address, we’ve sent reset instructions.';
  // JWT_REFRESH_SECRET is used as the HMAC key for password-reset codes.
  private readonly refreshSecret: string;
  private readonly refreshExpiresIn: string;
  private readonly saltRounds: number;

  private readonly dummyPasswordHash: string;

  private static readonly INVALID_LOGIN_MESSAGE =
    'Invalid email/username or password';

  private static readonly INVALID_GOOGLE_LOGIN_MESSAGE =
    'Google sign-in failed';

  /**
   * Linking Google to an existing password account. The Google user has
   * proved they own the email, so telling them the account exists leaks
   * nothing; the code lets the storefront ask for the password calmly
   * instead of showing an error.
   */
  static readonly GOOGLE_LINK_PASSWORD_REQUIRED =
    'GOOGLE_LINK_PASSWORD_REQUIRED';
  static readonly GOOGLE_LINK_PASSWORD_INVALID = 'GOOGLE_LINK_PASSWORD_INVALID';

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

    this.dummyPasswordHash = bcrypt.hashSync(
      randomBytes(32).toString('hex'),
      this.saltRounds,
    );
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
    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const existingGoogleUser = await this.prisma.user.findUnique({
        where: { googleId: identity.googleId },
        select: {
          id: true,
          role: true,
          authVersion: true,
        },
      });

      if (existingGoogleUser) {
        this.ensureGoogleUserRole(existingGoogleUser.role);

        return this.generateTokenPair(
          existingGoogleUser.id,
          existingGoogleUser.role,
          existingGoogleUser.authVersion,
        );
      }

      const existingEmailUser = await this.prisma.user.findUnique({
        where: { email: identity.email },
        select: {
          id: true,
          role: true,
          googleId: true,
          password: true,
          authVersion: true,
        },
      });

      if (existingEmailUser) {
        return this.linkGoogleIdentity(existingEmailUser, identity, password);
      }

      if (!identity.emailTrusted) {
        throw new UnauthorizedException(
          AuthService.INVALID_GOOGLE_LOGIN_MESSAGE,
        );
      }

      try {
        const user = await this.prisma.user.create({
          data: {
            email: identity.email,
            username: `google_${randomBytes(12).toString('hex')}`,
            displayName: identity.displayName,
            password: null,
            googleId: identity.googleId,
            role: Role.USER,
          },
          select: {
            id: true,
            role: true,
            authVersion: true,
          },
        });

        return this.generateTokenPair(user.id, user.role, user.authVersion);
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        ) {
          throw error;
        }
      }
    }

    throw new UnauthorizedException(AuthService.INVALID_GOOGLE_LOGIN_MESSAGE);
  }

  async login(
    identifier: { email?: string; username?: string },
    password: string,
  ) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException(AuthService.INVALID_LOGIN_MESSAGE);
    }

    const user = identifier.email
      ? await this.usersService.findByEmail(
          identifier.email.trim().toLowerCase(),
        )
      : identifier.username
        ? await this.usersService.findByUsername(identifier.username.trim())
        : null;

    const passwordHash = user?.password ?? this.dummyPasswordHash;

    const validPassword = await bcrypt.compare(password, passwordHash);

    if (!user?.password || !validPassword) {
      throw new UnauthorizedException(AuthService.INVALID_LOGIN_MESSAGE);
    }

    return this.generateTokenPair(user.id, user.role, user.authVersion);
  }

  async requestPasswordReset(email: string, requestedLocale?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        authVersion: true,
        passwordResetTokenHash: true,
        passwordResetCodeHash: true,
        passwordResetTokenExpiresAt: true,
        passwordResetRequestedAt: true,
        passwordResetAttempts: true,
      },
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
          authVersion: user.authVersion,
          passwordResetTokenHash: user.passwordResetTokenHash,
          passwordResetCodeHash: user.passwordResetCodeHash,
          passwordResetRequestedAt: user.passwordResetRequestedAt,
          passwordResetAttempts: user.passwordResetAttempts,
          OR: [
            { passwordResetRequestedAt: null },
            { passwordResetRequestedAt: { lte: cooldownExpiresAt } },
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
          const locale = this.getResetLocale(requestedLocale);
          const resetUrl = this.buildPasswordResetUrl(token, locale);
          await this.passwordResetEmailService.sendPasswordResetEmail(
            user.email,
            resetUrl,
            code,
            locale,
          );
        } catch (error) {
          this.logger.error(
            `Password reset email delivery failed: ${describePasswordResetMailFailure(error)}`,
          );
          try {
            // SMTP may fail after the previous challenge has expired.
            const canRestorePreviousChallenge = Boolean(
              user.passwordResetTokenHash &&
              user.passwordResetCodeHash &&
              user.passwordResetTokenExpiresAt &&
              user.passwordResetTokenExpiresAt > new Date() &&
              user.passwordResetAttempts < PASSWORD_RESET_MAX_ATTEMPTS,
            );
            // Compare-and-set: never restore a consumed, modified or newer challenge.
            await this.prisma.user.updateMany({
              where: {
                id: user.id,
                authVersion: user.authVersion,
                passwordResetTokenHash: tokenHash,
                passwordResetCodeHash: codeHash,
                passwordResetRequestedAt: now,
                passwordResetAttempts: 0,
              },
              data: {
                passwordResetTokenHash: canRestorePreviousChallenge
                  ? user.passwordResetTokenHash
                  : null,
                passwordResetCodeHash: canRestorePreviousChallenge
                  ? user.passwordResetCodeHash
                  : null,
                passwordResetTokenExpiresAt: canRestorePreviousChallenge
                  ? user.passwordResetTokenExpiresAt
                  : null,
                passwordResetRequestedAt: canRestorePreviousChallenge
                  ? user.passwordResetRequestedAt
                  : null,
                passwordResetAttempts: canRestorePreviousChallenge
                  ? user.passwordResetAttempts
                  : 0,
                passwordResetLockedUntil: null,
              },
            });
          } catch {
            this.logger.error(
              'Password reset delivery recovery failed: DATABASE',
            );
          }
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
          passwordResetAttempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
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
          passwordResetAttempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
        },
        data: {
          password: hashedPassword,
          googleId: null,
          authVersion: { increment: 1 },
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

    if (
      !user ||
      !user.passwordResetCodeHash ||
      !user.passwordResetTokenExpiresAt ||
      user.passwordResetTokenExpiresAt <= now ||
      user.passwordResetAttempts >= PASSWORD_RESET_MAX_ATTEMPTS
    ) {
      throw new BadRequestException('Invalid or expired password reset code');
    }

    const codeHash = this.hashResetCode(user.id, code);
    if (codeHash !== user.passwordResetCodeHash) {
      await this.recordInvalidResetCode(
        user.id,
        user.passwordResetCodeHash,
        now,
      );
      throw new BadRequestException('Invalid or expired password reset code');
    }

    return { userId: user.id, codeHash };
  }

  async refresh(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: {
        tokenHash: this.hashToken(rawRefreshToken),
      },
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

    if (!user || user.authVersion !== storedToken.authVersion) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const now = new Date();

    const result = await this.prisma.$transaction(
      async (transaction) => {
        const revoked = await transaction.refreshToken.updateMany({
          where: {
            id: storedToken.id,
            authVersion: user.authVersion,
            revokedAt: null,
            expiresAt: { gt: now },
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
                userId: user.id,
                authVersion: user.authVersion,
                revokedAt: null,
              },
              data: {
                revokedAt: now,
              },
            });

            return {
              status: 'reuse' as const,
              rawToken: null,
            };
          }

          return {
            status: 'invalid' as const,
            rawToken: null,
          };
        }

        const newToken = await this.createRefreshToken(
          user.id,
          user.authVersion,
          transaction,
        );

        await transaction.refreshToken.update({
          where: { id: storedToken.id },
          data: {
            replacedBy: newToken.id,
          },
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

    if (result.status === 'reuse') {
      throw new UnauthorizedException(
        'Token reuse detected. All sessions revoked.',
      );
    }

    if (result.status === 'invalid') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return {
      ...this.issueAccessToken(user.id, user.role, user.authVersion),
      refreshToken: result.rawToken,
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

  private async generateTokenPair(userId: string, role: Role, authVersion = 0) {
    const { rawToken } = await this.createRefreshToken(userId, authVersion);

    return {
      ...this.issueAccessToken(userId, role, authVersion),
      refreshToken: rawToken,
      user: await this.usersService.findPublicById(userId),
    };
  }

  private async createRefreshToken(
    userId: string,
    authVersion = 0,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    const expiresAt = new Date();
    const match = this.refreshExpiresIn.match(/^(\d+)(s|m|h|d)$/);

    if (match) {
      const value = Number(match[1]);

      const unit = {
        s: 1000,
        m: 60000,
        h: 3600000,
        d: 86400000,
      }[match[2] as 's' | 'm' | 'h' | 'd'];

      expiresAt.setTime(expiresAt.getTime() + value * unit);
    } else {
      expiresAt.setDate(expiresAt.getDate() + 7);
    }

    const record = await transaction.refreshToken.create({
      data: {
        tokenHash,
        userId,
        expiresAt,
        authVersion,
      },
    });

    return {
      rawToken,
      id: record.id,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashResetCode(userId: string, code: string): string {
    return createHmac('sha256', this.refreshSecret)
      .update(`${userId}:${code}`)
      .digest('hex');
  }

  private async recordInvalidResetCode(
    userId: string,
    codeHash: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      await transaction.user.updateMany({
        where: {
          id: userId,
          passwordResetCodeHash: codeHash,
          passwordResetTokenExpiresAt: { gt: now },
          passwordResetAttempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
        },
        data: { passwordResetAttempts: { increment: 1 } },
      });
      // Both statements hold the same row lock until commit; concurrent guesses
      // cannot reset or exceed the attempt budget of this challenge.
      await transaction.user.updateMany({
        where: {
          id: userId,
          passwordResetCodeHash: codeHash,
          passwordResetAttempts: { gte: PASSWORD_RESET_MAX_ATTEMPTS },
        },
        data: {
          passwordResetTokenHash: null,
          passwordResetCodeHash: null,
          passwordResetTokenExpiresAt: null,
          passwordResetLockedUntil: null,
        },
      });
    });
  }

  private getResetLocale(locale?: string): 'ru' | 'ky' | 'en' {
    return locale === 'ky' || locale === 'en' ? locale : 'ru';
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

  private issueAccessToken(userId: string, role: Role, authVersion: number) {
    const accessToken = this.jwtService.sign({
      sub: userId,
      userId,
      role,
      tokenUse: 'access',
      authVersion,
    });

    return {
      accessToken,
      tokenType: 'Bearer' as const,
    };
  }

  private googleLinkError(code?: string) {
    return new UnauthorizedException(
      code
        ? { message: AuthService.INVALID_GOOGLE_LOGIN_MESSAGE, code }
        : AuthService.INVALID_GOOGLE_LOGIN_MESSAGE,
    );
  }

  private async linkGoogleIdentity(
    user: {
      id: string;
      role: Role;
      googleId: string | null;
      password: string | null;
      authVersion: number;
    },
    identity: GoogleIdentity,
    password?: string,
  ) {
    this.ensureGoogleUserRole(user.role);

    if (user.googleId === identity.googleId) {
      return this.generateTokenPair(user.id, user.role, user.authVersion);
    }

    if (user.googleId) {
      throw new UnauthorizedException(AuthService.INVALID_GOOGLE_LOGIN_MESSAGE);
    }

    if (!password) {
      throw this.googleLinkError(
        user.password ? AuthService.GOOGLE_LINK_PASSWORD_REQUIRED : undefined,
      );
    }

    const passwordMatches =
      Buffer.byteLength(password, 'utf8') <= 72 &&
      (await bcrypt.compare(password, user.password ?? this.dummyPasswordHash));

    if (!user.password || !passwordMatches) {
      throw this.googleLinkError(
        user.password ? AuthService.GOOGLE_LINK_PASSWORD_INVALID : undefined,
      );
    }

    try {
      await this.prisma.$transaction(async (transaction) => {
        const result = await transaction.user.updateMany({
          where: {
            id: user.id,
            role: Role.USER,
            googleId: null,
            password: user.password,
            authVersion: user.authVersion,
          },
          data: {
            googleId: identity.googleId,
            authVersion: { increment: 1 },
            passwordResetTokenHash: null,
            passwordResetCodeHash: null,
            passwordResetTokenExpiresAt: null,
            passwordResetRequestedAt: null,
            passwordResetAttempts: 0,
            passwordResetLockedUntil: null,
          },
        });

        if (result.count !== 1) {
          throw new UnauthorizedException(
            AuthService.INVALID_GOOGLE_LOGIN_MESSAGE,
          );
        }

        await transaction.refreshToken.updateMany({
          where: {
            userId: user.id,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new UnauthorizedException(
          AuthService.INVALID_GOOGLE_LOGIN_MESSAGE,
        );
      }

      throw error;
    }

    return this.generateTokenPair(user.id, user.role, user.authVersion + 1);
  }

  private ensureGoogleUserRole(role: Role): void {
    if (role !== Role.USER) {
      throw new UnauthorizedException(AuthService.INVALID_GOOGLE_LOGIN_MESSAGE);
    }
  }
}
