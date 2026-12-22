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
      'test/confirmation-dialog.test.tsx',
      'test/admin-deletion-confirmation.test.tsx',
      'test/admin-banners.test.tsx',
      'test/admin-header-locale.test.tsx',
      'test/admin-orders-status.test.tsx',
      'test/admin-icon-action.test.tsx',
      'test/admin-user-role.test.tsx',
      'test/admin-user-create.test.tsx',
      'test/admin-user-revoke.test.tsx',
      'test/custom-select.test.tsx',
      'test/storefront-banner.test.tsx',
      'test/product-image-compatibility.test.tsx',
      'test/product-stock-button.test.tsx',
      'test/warehouse-dashboard.test.tsx',
      'test/warehouse-api.vitest.ts',
      'test/storefront-landmarks.test.tsx',
      'test/site-layout.test.tsx',
      'test/cart-merge-retry.vitest.ts',
      'test/auth-cart.vitest.ts',
      'test/safe-auth-redirect.vitest.ts',
      'test/auth-recovery-navigation.test.tsx',
      'test/storefront-header.test.tsx',
      'test/staff-navigation.test.tsx',
      'test/storefront-search.test.tsx',
      'test/admin-product-form.test.tsx',
      'test/storefront-localization.vitest.ts',
      'test/admin-analytics-period.vitest.ts',
      'test/admin-analytics-dashboard.test.tsx',
      'test/admin-analytics-report.vitest.ts',
      'test/google-sign-in.test.tsx',
      'test/favorites-clean.test.tsx',
      'test/pr211-regressions.test.tsx',
      'test/order-price-summary.test.tsx',
    ],
  },
});
