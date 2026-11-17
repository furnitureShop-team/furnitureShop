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
      'test/admin-user-role.test.tsx',
      'test/warehouse-dashboard.test.tsx',
    ],
  },
});
    include: ['test/admin-user-role.test.tsx'],
  },
});
