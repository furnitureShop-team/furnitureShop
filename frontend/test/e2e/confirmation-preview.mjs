import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

// Isolated fixtures for reviewing confirmation UI without using the project DB.
let contacts = [
  {
    id: 'preview-contact',
    type: 'PHONE',
    value: '+996 555 123 456',
    sortOrder: 0,
  },
];
const user = {
  id: 'preview-admin',
  username: 'preview-admin',
  displayName: 'Preview Admin',
  email: 'preview@example.test',
  role: 'ADMIN',
  userType: 'INDIVIDUAL',
};
const category = {
  id: 'preview-category',
  name: 'Стулья',
  slug: 'chairs',
  parentId: null,
  segment: 'COMMON',
};
const image = {
  id: 'preview-image',
  productId: 'preview-product',
  url: '/baha_logo_dark.png',
  alt: 'Фото стула',
  sortOrder: 0,
  isMain: true,
  type: 'IMAGE',
  createdAt: '2026-12-18T00:00:00Z',
};
const product = {
  id: 'preview-product',
  name: 'Стул Nordic',
  slug: 'nordic-chair',
  price: '6500',
  oldPrice: null,
  wholesalePrice: null,
  currency: 'KGS',
  stock: 5,
  isActive: true,
  isNew: false,
  isHit: false,
  isSale: false,
  inventoryManaged: false,
  categoryId: category.id,
  category,
  characteristics: {},
  images: [image],
};
const banner = {
  id: 'preview-banner',
  title: 'Новая коллекция',
  image: '/baha_logo_dark.png',
  alt: 'Коллекция мебели',
  link: '/catalog',
  isActive: true,
  sortOrder: 0,
  startsAt: null,
  endsAt: null,
};
const api = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  response.setHeader('content-type', 'application/json');
  let data = [];
  if (path === '/auth/refresh')
    data = { accessToken: 'preview-token', tokenType: 'Bearer' };
  if (path === '/auth/me') data = user;
  if (path === '/cart') data = { items: [] };
  if (path === '/contacts' || path === '/contacts/admin')
    data = {
      contacts,
      socialLinks: [
        {
          id: 'preview-social',
          platform: 'INSTAGRAM',
          url: 'https://instagram.com/example',
        },
      ],
    };
  if (path === '/categories') data = [category];
  if (path === '/banners/admin') data = [banner];
  if (path === '/products/admin/list')
    data = { data: [product], total: 1, page: 1, limit: 10, totalPages: 1 };
  if (path === '/products/admin/preview-product') data = product;
  if (path === '/products/admin/characteristics')
    data = { material: [], assemblyRequired: [true, false] };
  if (path === '/products')
    data = { data: [], total: 0, page: 1, limit: 12, totalPages: 0 };
  if (
    request.method === 'DELETE' &&
    path === '/contacts/admin/preview-contact'
  ) {
    contacts = [];
    response.statusCode = 204;
    response.end();
    return;
  }
  response.end(JSON.stringify(data));
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const next = spawn(
  process.execPath,
  [
    'node_modules/next/dist/bin/next',
    'dev',
    '--hostname',
    '127.0.0.1',
    '--port',
    '3101',
  ],
  {
    env: {
      ...process.env,
      API_URL_SERVER: `http://127.0.0.1:${api.address().port}`,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: 'inherit',
  },
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => next.kill());
next.on('error', (error) => {
  console.error(error);
  api.close();
  process.exitCode = 1;
});
next.on('exit', (code) => {
  api.close();
  process.exitCode = code ?? 1;
});
