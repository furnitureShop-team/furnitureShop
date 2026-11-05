import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getRefreshCookieOptions } from './auth.controller.js';

describe('Auth Cookie Options (Task-118 / S-07)', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.unstubAllEnvs();
  });

  it('sets secure: false in development environment', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const options = getRefreshCookieOptions();

    expect(options.httpOnly).toBe(true);
    expect(options.secure).toBe(false);
    expect(options.sameSite).toBe('lax');
  });

  it('sets secure: true in production environment', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const options = getRefreshCookieOptions();

    expect(options.httpOnly).toBe(true);
    expect(options.secure).toBe(true);
    expect(options.sameSite).toBe('lax');
  });
});
