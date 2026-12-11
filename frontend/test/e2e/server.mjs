import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';

// Server-rendered catalog requests use an isolated API, never the project DB.
const api = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  response.setHeader('content-type', 'application/json');
  response.end(
    JSON.stringify(
      url.pathname === '/products'
        ? {
            data: [],
            total: 0,
            page: Number(url.searchParams.get('page') ?? 1),
            limit: 12,
            totalPages: 0,
          }
        : [],
    ),
  );
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');

const next = spawn(
  process.execPath,
  [
    'node_modules/next/dist/bin/next',
    'start',
    '--hostname',
    '127.0.0.1',
    '--port',
    process.env.AUTH_RECOVERY_TEST_PORT ?? '3100',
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

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => next.kill());
}
next.on('error', (error) => {
  console.error(error);
  api.close();
  process.exitCode = 1;
});
next.on('exit', (code) => {
  api.close();
  process.exitCode = code ?? 1;
});
