import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';

export const SUPPORT_COOKIE = 'support_session';
// Browsers reach the API through the storefront's /api proxy (REST and
// /api/socket.io), so the cookie is scoped to that prefix.
export const SUPPORT_COOKIE_PATH = '/api';
export const SUPPORT_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function getSupportCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: SUPPORT_COOKIE_PATH,
    maxAge: SUPPORT_SESSION_MAX_AGE_MS,
  };
}

/** 256 random bits; the database keeps only the hash. */
export function createSupportSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSupportSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The session token from a Cookie header, or null. */
export function readSupportSessionToken(
  cookieHeader: string | undefined,
): string | null {
  if (!cookieHeader) return null;
  for (const entry of cookieHeader.split(';')) {
    const [name, ...rest] = entry.trim().split('=');
    if (name !== SUPPORT_COOKIE) continue;
    const value = rest.join('=');
    // Only tokens we could have issued (43 base64url characters).
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  }
  return null;
}
