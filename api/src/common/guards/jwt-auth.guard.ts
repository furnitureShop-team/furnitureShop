import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { AuthRequest } from '../../auth/types/auth-request.type.js';

type JwtPayload = {
  sub?: unknown;
  exp?: unknown;
  tokenUse?: unknown;
  authVersion?: unknown;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      throw new UnauthorizedException();
    }

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(match[1]);
    } catch {
      throw new UnauthorizedException();
    }

    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      !payload.sub.trim() ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      payload.tokenUse !== 'access'
    ) {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        authVersion: true,
      },
    });

    const tokenVersion =
      payload.authVersion === undefined ? 0 : payload.authVersion;

    if (!user || user.authVersion !== tokenVersion) {
      throw new UnauthorizedException();
    }

    request.user = {
      id: user.id,
      role: user.role,
    };

    return true;
  }
}
