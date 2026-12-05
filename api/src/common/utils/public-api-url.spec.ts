import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPublicApiOrigin } from './public-api-url.js';

afterEach(() => vi.unstubAllEnvs());

describe('public API origin', () => {
  it.each([
    ['http://localhost:3001', 'http://localhost:3001'],
    ['https://assets.example.test/', 'https://assets.example.test'],
    ['https://assets.example.test:8443', 'https://assets.example.test:8443'],
  ])('normalizes %s', (value, origin) => {
    vi.stubEnv('PUBLIC_API_URL', value);
    expect(getPublicApiOrigin()).toBe(origin);
  });

  it.each([
    undefined,
    '',
    ' https://assets.example.test',
    'https://assets.example.test ',
    'not a URL',
    'ftp://assets.example.test',
    'https://assets.example.test/static',
    'https://assets.example.test/?query=1',
    'https://assets.example.test/?',
    'https://assets.example.test/#',
    'https://assets.example.test/#fragment',
    'https://user:password@assets.example.test',
  ])('rejects an invalid origin: %s', (value) => {
    vi.stubEnv('PUBLIC_API_URL', value);
    expect(getPublicApiOrigin).toThrow('PUBLIC_API_URL');
  });
});
