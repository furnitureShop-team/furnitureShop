import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AuthController,
  getRefreshCookieOptions,
  REFRESH_COOKIE_PATH,
} from './auth.controller.js';
import type { Response, Request } from 'express';
import type { AuthService } from './auth.service.js';

describe('Auth Cookie Options & Endpoints Path (Task-118 / S-07)', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.unstubAllEnvs();
  });

  describe('getRefreshCookieOptions', () => {
    it('sets path to /api/auth and secure: false in development environment', () => {
      vi.stubEnv('NODE_ENV', 'development');
      const options = getRefreshCookieOptions();

      expect(options.httpOnly).toBe(true);
      expect(options.secure).toBe(false);
      expect(options.sameSite).toBe('lax');
      expect(options.path).toBe('/api/auth');
    });

    it('sets path to /api/auth and secure: true in production environment', () => {
      vi.stubEnv('NODE_ENV', 'production');
      const options = getRefreshCookieOptions();

      expect(options.httpOnly).toBe(true);
      expect(options.secure).toBe(true);
      expect(options.sameSite).toBe('lax');
      expect(options.path).toBe('/api/auth');
    });
  });

  describe('AuthController cookie path enforcement', () => {
    const mockAuthService = {
      register: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
    } as unknown as AuthService;

    let controller: AuthController;
    let mockResponse: Partial<Response>;

    beforeEach(() => {
      controller = new AuthController(mockAuthService);
      mockResponse = {
        cookie: vi.fn(),
        clearCookie: vi.fn(),
      };
    });

    it('register endpoint sets refresh_token with Path=/api/auth', async () => {
      vi.spyOn(mockAuthService, 'register').mockResolvedValueOnce({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        tokenType: 'Bearer',
        user: {} as any,
      });

      await controller.register(
        {
          email: 'test@example.com',
          password: 'Password123!',
          username: 'testuser',
        },
        mockResponse as Response,
      );

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'refresh-token',
        expect.objectContaining({
          path: '/api/auth',
          httpOnly: true,
          sameSite: 'lax',
        }),
      );
    });

    it('login endpoint sets refresh_token with Path=/api/auth', async () => {
      vi.spyOn(mockAuthService, 'login').mockResolvedValueOnce({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        tokenType: 'Bearer',
        user: {} as any,
      });

      await controller.login(
        { email: 'test@example.com', password: 'Password123!' },
        mockResponse as Response,
      );

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'refresh-token',
        expect.objectContaining({
          path: '/api/auth',
          httpOnly: true,
          sameSite: 'lax',
        }),
      );
    });

    it('refresh endpoint sets refresh_token with Path=/api/auth', async () => {
      vi.spyOn(mockAuthService, 'refresh').mockResolvedValueOnce({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        tokenType: 'Bearer',
        user: {} as any,
      });

      const mockRequest = {
        headers: { cookie: 'refresh_token=old-refresh-token' },
      } as Request;

      await controller.refresh(mockRequest, mockResponse as Response);

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'new-refresh-token',
        expect.objectContaining({
          path: '/api/auth',
          httpOnly: true,
          sameSite: 'lax',
        }),
      );
    });

    it('logout endpoint clears cookie with identical Path=/api/auth and security options', async () => {
      const mockRequest = {
        headers: { cookie: 'refresh_token=token-to-clear' },
      } as Request;

      await controller.logout(mockRequest, mockResponse as Response);

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.objectContaining({
          path: '/api/auth',
          httpOnly: true,
          sameSite: 'lax',
        }),
      );
    });

    it('matches path isolation: only /api/auth subroutes match cookie path', () => {
      const allowedPaths = [
        '/api/auth/refresh',
        '/api/auth/logout',
        '/api/auth/login',
      ];
      const disallowedPaths = ['/api/products', '/api/users', '/', '/products'];

      for (const path of allowedPaths) {
        expect(path.startsWith(REFRESH_COOKIE_PATH)).toBe(true);
      }

      for (const path of disallowedPaths) {
        expect(path.startsWith(REFRESH_COOKIE_PATH)).toBe(false);
      }
    });
  });
});
