import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthRequest } from '../../auth/types/auth-request.type.js';

type JwtPayload = {
  sub?: unknown;
  exp?: unknown;
  tokenUse?: unknown;
  authVersion?: unknown;
};

@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      return true;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(match[1]);

      if (
        payload &&
        typeof payload === 'object' &&
        typeof payload.sub === 'string' &&
        payload.sub.trim().length > 0 &&
        typeof payload.exp === 'number' &&
        Number.isFinite(payload.exp) &&
        payload.tokenUse === 'access'
      ) {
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

        if (user && user.authVersion === tokenVersion) {
          request.user = {
            id: user.id,
            role: user.role,
          };
        }
      }
    } catch {}

    return true;
  }
}
