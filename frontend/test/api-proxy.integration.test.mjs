import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const frontendDir = fileURLToPath(new URL('..', import.meta.url));

async function getAvailablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForNext(url, nextProcess, getLogs) {
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    if (nextProcess.exitCode !== null) {
      throw new Error(`Next.js exited before starting:\n${getLogs()}`);
    }

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch {}

    await delay(300);
  }

  throw new Error(`Next.js did not start in time:\n${getLogs()}`);
}

test(
  'forwards the trusted ingress client IP through the /api rewrite',
  { timeout: 90_000 },
  async (t) => {
    const receivedForwardedFor = [];
    const apiServer = createServer((request, response) => {
      receivedForwardedFor.push(request.headers['x-forwarded-for']);
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ path: request.url }));
    });
    apiServer.listen(0, '127.0.0.1');
    await once(apiServer, 'listening');

    const apiPort = apiServer.address().port;
    const nextPort = await getAvailablePort();
    const nextLogs = [];
    const nextProcess = spawn(
      process.execPath,
      [
        'node_modules/next/dist/bin/next',
        'dev',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(nextPort),
      ],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          API_URL_SERVER: `http://127.0.0.1:${apiPort}`,
          NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const collectLogs = (stream) => {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        nextLogs.push(chunk);
        if (nextLogs.join('').length > 12_000) nextLogs.shift();
      });
    };
    collectLogs(nextProcess.stdout);
    collectLogs(nextProcess.stderr);

    t.after(async () => {
      nextProcess.kill('SIGTERM');
      await Promise.race([once(nextProcess, 'exit'), delay(5_000)]);
      apiServer.close();
    });

    const nextUrl = `http://127.0.0.1:${nextPort}`;
    await waitForNext(`${nextUrl}/api/health`, nextProcess, () =>
      nextLogs.join(''),
    );
    receivedForwardedFor.length = 0;

    const response = await fetch(`${nextUrl}/api/client-ip?source=test`, {
      headers: {
        'X-Real-IP': '203.0.113.42',
        'X-Forwarded-For': '198.51.100.99',
      },
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { path: '/client-ip?source=test' });
    assert.deepEqual(receivedForwardedFor, ['203.0.113.42']);

    const spoofedResponse = await fetch(`${nextUrl}/api/client-ip`, {
      headers: { 'X-Forwarded-For': '198.51.100.99' },
    });

    assert.equal(spoofedResponse.status, 200);
    assert.deepEqual(receivedForwardedFor, ['203.0.113.42', undefined]);
  },
);
