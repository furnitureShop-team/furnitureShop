import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isApprovedBannerImageUrl } from './banner-image-policy.js';

describe('banner image URL policy', () => {
  beforeEach(() => {
    vi.stubEnv('PUBLIC_API_URL', 'https://assets.example.test');
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([
    'https://assets.example.test/static/demo/banner.webp',
    'https://assets.example.test/static/demo/banner2.jpeg',
    'https://assets.example.test/static/uploads/banners/12345678-1234-1234-1234-123456789abc.png',
  ])('allows %s', (url) => {
    expect(isApprovedBannerImageUrl(url)).toBe(true);
  });

  it('allows the configured development HTTP origin', () => {
    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
    expect(
      isApprovedBannerImageUrl('http://localhost:3001/static/demo/banner.webp'),
    ).toBe(true);
  });

  it.each([
    undefined,
    null,
    '',
    'https://other.example.test/static/demo/banner.webp',
    'http://assets.example.test/static/demo/banner.webp',
    'https://assets.example.test:8443/static/demo/banner.webp',
    'https://assets.example.test/other/banner.webp',
    'https://assets.example.test/static/uploads/products/a.webp',
    'https://assets.example.test/static/demo/a.html',
    'https://assets.example.test/static/demo/a.svg',
    'https://assets.example.test/static/demo/banner.webp?v=1',
    'https://assets.example.test/static/demo/banner.webp?',
    'https://assets.example.test/static/demo/banner.webp#',
    'https://assets.example.test/static/demo/banner.webp#fragment',
    'https://user:password@assets.example.test/static/demo/banner.webp',
    'https://assets.example.test/static/demo/../demo/banner.webp',
    'https://assets.example.test/static/demo/%62anner.webp',
    'https://assets.example.test/static/demo/%252e%252e/banner.webp',
    'https://assets.example.test/static/demo/subfolder/banner.webp',
    'https://assets.example.test\\static\\demo\\banner.webp',
    ' https://assets.example.test/static/demo/banner.webp',
    'javascript:alert(1)',
    '//assets.example.test/static/demo/banner.webp',
  ])('rejects %s', (url) => {
    expect(isApprovedBannerImageUrl(url)).toBe(false);
  });
});
