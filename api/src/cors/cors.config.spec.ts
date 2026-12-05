import { describe, it, expect } from 'vitest';
import { getCorsOrigins } from './cors.config.js';

describe('IPv6 loopback CORS restrictions (Task-182)', () => {
  it.each([
    'https://[::1]',
    'https://[::1]:3000',
    'https://[::1]:8443',
    'https://[::1]:65535',
    'https://localhost:3000',
    'https://127.0.0.1:3000',
    'https://0.0.0.0:3000',
  ])('rejects the local production origin %s', (origin) => {
    expect(() =>
      getCorsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: origin }),
    ).toThrow('Localhost origin');
  });

  it.each(['development', 'test', undefined])(
    'allows configured IPv6 loopback outside production: %s',
    (nodeEnv) => {
      const origins = [
        'http://[::1]',
        'http://[::1]:3000',
        'https://[::1]',
        'https://[::1]:3000',
      ];

      expect(
        getCorsOrigins({
          NODE_ENV: nodeEnv,
          CORS_ORIGINS: origins.join(','),
        }),
      ).toEqual(origins);
    },
  );

  it('accepts valid HTTPS production origins, including a custom port', () => {
    expect(
      getCorsOrigins({
        NODE_ENV: 'production',
        CORS_ORIGINS:
          'https://shop.example.com, https://admin.example.com:8443',
      }),
    ).toEqual(['https://shop.example.com', 'https://admin.example.com:8443']);
  });

  it('rejects a production allowlist containing an IPv6 loopback entry', () => {
    expect(() =>
      getCorsOrigins({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://shop.example.com, https://[::1]:3000',
      }),
    ).toThrow('Localhost origin');
  });

  it.each(['http://shop.example.com', 'http://[::1]:3000'])(
    'preserves the production HTTPS requirement for %s',
    (origin) => {
      expect(() =>
        getCorsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: origin }),
      ).toThrow('Insecure CORS origin');
    },
  );

  it.each([
    'https://[::1]/',
    'https://[::1]/path',
    'https://[::1]?query=value',
    'https://[::1]#section',
    'https://user:password@[::1]',
  ])('preserves origin validation for %s', (origin) => {
    expect(() =>
      getCorsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: origin }),
    ).toThrow('Invalid CORS origin');
  });
});

describe('getCorsOrigins', () => {
  it('reads a single origin from the environment', () => {
    expect(
      getCorsOrigins({
        CORS_ORIGINS: 'https://shop.example.com',
      }),
    ).toEqual(['https://shop.example.com']);
  });

  it('trims origins, removes duplicates and ignores empty entries', () => {
    expect(
      getCorsOrigins({
        CORS_ORIGINS:
          ' http://localhost:3000, http://127.0.0.1:3000, http://localhost:3000, ',
      }),
    ).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('rejects a missing environment variable', () => {
    expect(() => getCorsOrigins({})).toThrow(
      'CORS_ORIGINS must contain at least one allowed origin',
    );
  });

  it.each(['', '   ', ', ,'])('rejects an empty origin list: %j', (value) => {
    expect(() => getCorsOrigins({ CORS_ORIGINS: value })).toThrow(
      'CORS_ORIGINS must contain at least one allowed origin',
    );
  });

  it.each([
    '*',
    'invalid-url',
    'ftp://shop.example.com',
    'https://shop.example.com/path',
    'https://shop.example.com/',
    'https://shop.example.com?query=value',
    'https://shop.example.com#section',
    'https://user:password@shop.example.com',
    'https://shop.example.com,invalid-url',
  ])('rejects an invalid origin configuration: %s', (value) => {
    expect(() => getCorsOrigins({ CORS_ORIGINS: value })).toThrow(
      'Invalid CORS origin',
    );
  });

  describe('Production environment restrictions (Task-119 / S-08)', () => {
    it('rejects insecure HTTP origins in production', () => {
      expect(() =>
        getCorsOrigins({
          CORS_ORIGINS: 'http://shop.example.com',
          NODE_ENV: 'production',
        }),
      ).toThrow('Insecure CORS origin');
    });

    it('rejects localhost origins in production', () => {
      expect(() =>
        getCorsOrigins({
          CORS_ORIGINS: 'https://localhost:3000',
          NODE_ENV: 'production',
        }),
      ).toThrow('Localhost origin');
    });

    it('accepts valid HTTPS origins in production', () => {
      const origins = getCorsOrigins({
        CORS_ORIGINS: 'https://shop.example.com, https://admin.example.com',
        NODE_ENV: 'production',
      });
      expect(origins).toEqual([
        'https://shop.example.com',
        'https://admin.example.com',
      ]);
    });
  });
});
