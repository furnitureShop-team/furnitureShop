import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AuthController,
  getRefreshCookieOptions,
  REFRESH_COOKIE_PATH,
  LEGACY_REFRESH_COOKIE_PATH,
  REFRESH_COOKIE,
} from './auth.controller.js';
import type { Response, Request } from 'express';
import type { AuthService } from './auth.service.js';
import type { GoogleIdentityService } from './google-identity.service.js';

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

    it('allows specifying legacy root path for cleanup', () => {
      const options = getRefreshCookieOptions(LEGACY_REFRESH_COOKIE_PATH);
      expect(options.path).toBe('/');
    });
  });

  describe('AuthController cookie path enforcement and legacy cleanup', () => {
    const mockAuthService = {
      register: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
    } as unknown as AuthService;

    const mockGoogleIdentityService = {
      verifyIdToken: vi.fn(),
    } as unknown as GoogleIdentityService;

    let controller: AuthController;
    let mockResponse: Partial<Response>;

    beforeEach(() => {
      vi.clearAllMocks();
      controller = new AuthController(
        mockAuthService,
        mockGoogleIdentityService,
      );
      mockResponse = {
        cookie: vi.fn(),
        clearCookie: vi.fn(),
      };
    });

    it('register endpoint sets cookie with Path=/api/auth and clears legacy Path=/', async () => {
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
        REFRESH_COOKIE,
        'refresh-token',
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/' }),
      );
    });

    it('login endpoint sets cookie with Path=/api/auth and clears legacy Path=/', async () => {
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
        REFRESH_COOKIE,
        'refresh-token',
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/' }),
      );
    });

    it('refresh endpoint sets rotated cookie with Path=/api/auth and clears legacy Path=/', async () => {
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
        REFRESH_COOKIE,
        'new-refresh-token',
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/' }),
      );
    });

    it('logout clears BOTH /api/auth and legacy / cookies', async () => {
      const mockRequest = {
        headers: { cookie: 'refresh_token=token-1' },
      } as Request;

      await controller.logout(mockRequest, mockResponse as Response);

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/' }),
      );
    });

    it('logout revokes ALL tokens when both legacy and new cookies are sent in request', async () => {
      const mockRequest = {
        headers: {
          cookie:
            'refresh_token=legacy-root-token; refresh_token=new-auth-token',
        },
      } as Request;

      await controller.logout(mockRequest, mockResponse as Response);

      expect(mockAuthService.logout).toHaveBeenCalledTimes(1);
      expect(mockAuthService.logout).toHaveBeenCalledWith([
        'legacy-root-token',
        'new-auth-token',
      ]);

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        REFRESH_COOKIE,
        expect.objectContaining({ path: '/' }),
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
