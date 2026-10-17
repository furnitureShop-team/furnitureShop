import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthRequest } from '../../auth/types/auth-request.type.js';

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
      const payload: any = await this.jwtService.verifyAsync(match[1]);

      if (payload && payload.sub && payload.tokenUse === 'access') {
        const user = await this.prisma.user.findUnique({
          where: { id: payload.sub },
          select: { id: true, role: true },
        });

        if (user) {
          request.user = user;
        }
      }
    } catch {

    }

    return true;
  }
}