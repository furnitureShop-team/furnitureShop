import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: [
      'test/admin-banners.test.tsx',
      'test/admin-user-role.test.tsx',
      'test/warehouse-dashboard.test.tsx',
      'test/storefront-landmarks.test.tsx',
      'test/cart-merge-retry.test.ts',
      'test/auth-cart-test.ts',
      'test/safe-auth-redirect.test.ts',
    ],
  },
});
