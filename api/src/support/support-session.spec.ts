import { describe, expect, it } from 'vitest';
import {
  createSupportSessionToken,
  getSupportCookieOptions,
  hashSupportSessionToken,
  readSupportSessionToken,
} from './support-session.js';

describe('support session cookie', () => {
  it('reads only well-formed tokens from the Cookie header', () => {
    const token = createSupportSessionToken();
    expect(readSupportSessionToken(`a=1; support_session=${token}; b=2`)).toBe(
      token,
    );
    expect(readSupportSessionToken('support_session=short')).toBeNull();
    expect(readSupportSessionToken('other=1')).toBeNull();
    expect(readSupportSessionToken(undefined)).toBeNull();
  });

  it('hashes tokens irreversibly and creates unique tokens', () => {
    const token = createSupportSessionToken();
    expect(hashSupportSessionToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(createSupportSessionToken()).not.toBe(token);
  });

  it('keeps the cookie away from scripts and other sites for 30 days', () => {
    expect(getSupportCookieOptions()).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/api',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  });
});
