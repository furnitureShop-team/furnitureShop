import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { authThrottle } from './auth-rate-limit.config.js';
import { AuthService } from './auth.service.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { VerifyPasswordResetCodeDto } from './dto/verify-password-reset-code.dto.js';
import type { AuthRequest } from './types/auth-request.type.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import { GoogleIdentityService } from './google-identity.service.js';

export const REFRESH_COOKIE = 'refresh_token';
export const REFRESH_COOKIE_PATH = '/api/auth';
export const LEGACY_REFRESH_COOKIE_PATH = '/';

export const getRefreshCookieOptions = (
  path: string = REFRESH_COOKIE_PATH,
): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path,
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly googleIdentityService: GoogleIdentityService,
  ) {}

  @Throttle(authThrottle('forgotPassword'))
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  requestPasswordReset(
    @Body() dto: ForgotPasswordDto,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.authService.requestPasswordReset(dto.email, acceptLanguage);
  }

  @Throttle(authThrottle('resetPassword'))
  @Post('verify-reset-code')
  @HttpCode(HttpStatus.OK)
  verifyPasswordResetCode(@Body() dto: VerifyPasswordResetCodeDto) {
    return this.authService.verifyPasswordResetCode(dto.email, dto.code);
  }

  @Throttle(authThrottle('resetPassword'))
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(
      { token: dto.token, email: dto.email, code: dto.code },
      dto.password,
    );
  }

  @Throttle(authThrottle('register'))
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.register(dto);
    this.setRefreshCookie(response, result.refreshToken);
    return {
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      user: result.user,
    };
  }

  @Throttle(authThrottle('login'))
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (Boolean(dto.email) === Boolean(dto.username)) {
      throw new BadRequestException('Provide either email or username');
    }

    const result = await this.authService.login(
      dto.email ? { email: dto.email } : { username: dto.username },
      dto.password,
    );
    this.setRefreshCookie(response, result.refreshToken);
    return {
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      user: result.user,
    };
  }

  /** Public: the storefront shows the Google button only when this is set. */
  @Get('google/config')
  googleConfig(@Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'no-store');
    return { clientId: this.googleIdentityService.getClientId() };
  }

  @Throttle(authThrottle('login'))
  @Post('google')
  @HttpCode(HttpStatus.OK)
  async loginWithGoogle(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const identity = await this.googleIdentityService.verifyIdToken(
      dto.idToken,
    );
    const result = await this.authService.loginWithGoogle(
      identity,
      dto.password,
    );

    this.setRefreshCookie(response, result.refreshToken);

    return {
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      user: result.user,
    };
  }

  @Post('refresh')
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tokens = this.readAllRefreshCookies(request);
    const result = await this.authService.refresh(tokens[0]);

    this.setRefreshCookie(response, result.refreshToken);

    return {
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      user: result.user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tokens = this.readAllRefreshCookies(request);

    await this.authService.logout(tokens);

    response.clearCookie(
      REFRESH_COOKIE,
      getRefreshCookieOptions(REFRESH_COOKIE_PATH),
    );
    response.clearCookie(
      REFRESH_COOKIE,
      getRefreshCookieOptions(LEGACY_REFRESH_COOKIE_PATH),
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthRequest) {
    return this.authService.getCurrentUser(request.user!.id);
  }

  public readAllRefreshCookies(request: Request): string[] {
    const cookieHeader = request.headers.cookie;
    if (!cookieHeader) return [];

    const tokens: string[] = [];
    const entries = cookieHeader.split(';').map((v) => v.trim());

    for (const entry of entries) {
      if (entry.startsWith(`${REFRESH_COOKIE}=`)) {
        try {
          const raw = entry.slice(REFRESH_COOKIE.length + 1);
          tokens.push(decodeURIComponent(raw));
        } catch {}
      }
    }

    return [...new Set(tokens)];
  }

  private setRefreshCookie(response: Response, token: string) {
    const configuredExpiry = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
    const match = configuredExpiry.match(/^(\d+)(s|m|h|d)$/);
    const maxAge = match
      ? Number(match[1]) *
        ({ s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const)[
          match[2] as 's' | 'm' | 'h' | 'd'
        ]
      : undefined;

    response.cookie(REFRESH_COOKIE, token, {
      ...getRefreshCookieOptions(REFRESH_COOKIE_PATH),
      ...(maxAge && { maxAge }),
    });

    response.clearCookie(
      REFRESH_COOKIE,
      getRefreshCookieOptions(LEGACY_REFRESH_COOKIE_PATH),
    );
  }
}
