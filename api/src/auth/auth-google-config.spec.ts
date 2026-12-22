import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';
import type { GoogleIdentityService } from './google-identity.service.js';

describe('GET /auth/google/config', () => {
  const build = (clientId: string | null) => {
    const google = { getClientId: vi.fn(() => clientId) };
    const response = { setHeader: vi.fn() };
    const controller = new AuthController(
      {} as AuthService,
      google as unknown as GoogleIdentityService,
    );
    return { controller, response };
  };

  it('returns the client id the API verifies tokens against', () => {
    const { controller, response } = build('id.apps.googleusercontent.com');

    expect(controller.googleConfig(response as unknown as Response)).toEqual({
      clientId: 'id.apps.googleusercontent.com',
    });
    // A changed .env must show up without waiting for a cache.
    expect(response.setHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'no-store',
    );
  });

  it('returns null when Google sign-in is not configured', () => {
    const { controller, response } = build(null);
    expect(controller.googleConfig(response as unknown as Response)).toEqual({
      clientId: null,
    });
  });
});
