import type { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';

export type TokenUser = { id: string; role: Role; expiresAt: number };

/**
 * The same checks as JwtAuthGuard, for WebSocket handshakes: a valid access
 * token (not a refresh token) of an existing user, with the role read from
 * the database rather than trusted from the token.
 */
export async function resolveAccessTokenUser(
  jwtService: JwtService,
  prisma: PrismaService,
  token: unknown,
): Promise<TokenUser | null> {
  if (typeof token !== 'string' || !token || token.length > 4096) return null;

  let payload: {
    sub?: unknown;
    exp?: unknown;
    tokenUse?: unknown;
    authVersion?: unknown;
  };
  try {
    payload = await jwtService.verifyAsync(token);
  } catch {
    return null;
  }

  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    !payload.sub.trim() ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.tokenUse !== 'access'
  ) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, authVersion: true },
  });

  // Tokens issued before a password change or a Google link are revoked
  // (authVersion), exactly as JwtAuthGuard treats them.
  const tokenVersion = payload.authVersion ?? 0;
  if (!user || user.authVersion !== tokenVersion) return null;

  return { id: user.id, role: user.role, expiresAt: payload.exp * 1000 };
}
