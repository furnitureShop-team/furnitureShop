import { LoginDto } from './dto/login.dto.js';
import { AuthService } from './auth.service.js';
import type { CookieOptions, Request, Response } from 'express';
import { RegisterDto } from './dto/register.dto.js';
import type { AuthRequest } from './types/auth-request.type.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { authThrottle } from './auth-rate-limit.config.js';

const REFRESH_COOKIE = 'refresh_token';
const REFRESH_COOKIE_PATH = '/';

export const getRefreshCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: process.env.REFRESH_COOKIE_PATH ?? REFRESH_COOKIE_PATH,
});

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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

  @Post('refresh')
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.refresh(
      this.readRefreshCookie(request),
    );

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
    await this.authService.logout(this.readRefreshCookie(request));

    response.clearCookie(REFRESH_COOKIE, getRefreshCookieOptions());
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthRequest) {
    return this.authService.getCurrentUser(request.user!.id);
  }

  private readRefreshCookie(request: Request): string | undefined {
    const cookieHeader = request.headers.cookie;
    if (!cookieHeader) return undefined;

    const entry = cookieHeader
      .split(';')
      .map((value) => value.trim())
      .find((value) => value.startsWith(`${REFRESH_COOKIE}=`));
    if (!entry) return undefined;

    try {
      return decodeURIComponent(entry.slice(REFRESH_COOKIE.length + 1));
    } catch {
      return undefined;
    }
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
      ...getRefreshCookieOptions(),
      ...(maxAge && { maxAge }),
    });
  }
}
