import type { StringValue } from 'ms';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { UsersModule } from '../users/users.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PasswordResetEmailService } from './password-reset-email.service.js';
import { GoogleIdentityService } from './google-identity.service.js';

@Module({
  imports: [
    PrismaModule,
    UsersModule,
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;
        const refreshSecret = process.env.JWT_REFRESH_SECRET;
        const accessExpiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
        const refreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

        if (!secret?.trim()) {
          throw new Error('JWT_SECRET is required');
        }
        if (!refreshSecret?.trim()) {
          throw new Error('JWT_REFRESH_SECRET is required');
        }
        if (
          secret !== secret.trim() ||
          refreshSecret !== refreshSecret.trim()
        ) {
          throw new Error(
            'JWT secrets must not contain leading or trailing whitespace',
          );
        }
        if (secret === refreshSecret) {
          throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must differ');
        }
        if (
          Buffer.byteLength(secret, 'utf8') < 32 ||
          Buffer.byteLength(refreshSecret, 'utf8') < 32
        ) {
          throw new Error('JWT secrets must each be at least 32 characters');
        }
        if (!/^[1-9]\d*[smhd]$/.test(accessExpiresIn)) {
          throw new Error(
            'JWT_ACCESS_EXPIRES_IN must be a positive duration (for example 15m)',
          );
        }
        if (!/^[1-9]\d*[smhd]$/.test(refreshExpiresIn)) {
          throw new Error(
            'JWT_REFRESH_EXPIRES_IN must be a positive duration (for example 7d)',
          );
        }

        return {
          secret,
          signOptions: {
            algorithm: 'HS256',
            expiresIn: accessExpiresIn as StringValue,
          },
          verifyOptions: {
            algorithms: ['HS256'],
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordResetEmailService,
    GoogleIdentityService,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [JwtAuthGuard, RolesGuard, JwtModule, PrismaModule],
})
export class AuthModule {}
