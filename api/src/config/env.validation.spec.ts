import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';

describe('PUBLIC_API_URL configuration', () => {
  it('accepts a development URL', () => {
    const config = validateEnv({
      PUBLIC_API_URL: 'http://localhost:3001',
    });

    expect(config.PUBLIC_API_URL).toBe('http://localhost:3001');
  });

  it('accepts a production HTTPS URL', () => {
    const config = validateEnv({
      PUBLIC_API_URL: 'https://api.example.com',
    });

    expect(config.PUBLIC_API_URL).toBe('https://api.example.com');
  });

  it('normalizes a trailing slash', () => {
    const config = validateEnv({
      PUBLIC_API_URL: 'https://api.example.com/',
    });

    expect(config.PUBLIC_API_URL).toBe('https://api.example.com');
  });

  it.each([
    undefined,
    '',
    '   ',
    'localhost:3001',
    'not-a-url',
    'ftp://example.com',
    'https://api.example.com/api',
    'https://api.example.com/?token=123',
    'https://api.example.com/#fragment',
    'https://user:password@api.example.com',
  ])('rejects invalid PUBLIC_API_URL: %s', (value) => {
    expect(() => validateEnv({ PUBLIC_API_URL: value })).toThrow(
      /PUBLIC_API_URL/,
    );
  });

  it('preserves other environment variables', () => {
    const config = validateEnv({
      PUBLIC_API_URL: 'http://localhost:3001',
      NODE_ENV: 'development',
    });

    expect(config.NODE_ENV).toBe('development');
  });
});
