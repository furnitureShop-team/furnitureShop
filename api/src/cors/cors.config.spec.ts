import { getCorsOrigins } from './cors.config.js';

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
});
