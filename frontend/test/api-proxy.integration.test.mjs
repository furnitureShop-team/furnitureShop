import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';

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

function createTestIngress(nextPort, secret) {
  return createServer((incoming, outgoing) => {
    const headers = { ...incoming.headers };
    delete headers['x-real-ip'];
    delete headers['x-forwarded-for'];
    delete headers['x-ingress-proxy-secret'];
    headers['x-real-ip'] = incoming.socket.remoteAddress ?? '';
    headers['x-ingress-proxy-secret'] = secret;

    const nextRequest = httpRequest(
      {
        hostname: '127.0.0.1',
        port: nextPort,
        method: incoming.method,
        path: incoming.url,
        headers,
      },
      (nextResponse) => {
        outgoing.writeHead(
          nextResponse.statusCode ?? 502,
          nextResponse.headers,
        );
        nextResponse.pipe(outgoing);
      },
    );

    nextRequest.on('error', () => {
      outgoing.writeHead(502);
      outgoing.end();
    });
    incoming.pipe(nextRequest);
  });
}

test(
  'preserves trusted API proxying and optimizes images from the public origin',
  { timeout: 90_000 },
  async (t) => {
    const imageBytes = await readFile(
      new URL('../public/baha_logo_dark.png', import.meta.url),
    );
    const assetRequests = [];
    const assetServer = createServer((incoming, response) => {
      assetRequests.push(incoming.url);
      if (incoming.url !== '/static/demo/banner.png') {
        response.writeHead(404).end();
        return;
      }
      response.setHeader('content-type', 'image/png');
      response.end(imageBytes);
    });
    assetServer.listen(0, '127.0.0.1');
    await once(assetServer, 'listening');
    const assetOrigin = `http://127.0.0.1:${assetServer.address().port}`;

    const receivedForwardedFor = [];
    const receivedPaths = [];
    const apiServer = createServer((request, response) => {
      receivedForwardedFor.push(request.headers['x-forwarded-for']);
      receivedPaths.push(request.url);
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ path: request.url }));
    });
    apiServer.listen(0, '127.0.0.1');
    await once(apiServer, 'listening');

    const apiPort = apiServer.address().port;
    const nextPort = await getAvailablePort();
    const ingressSecret = 'test-only-ingress-secret';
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
          PUBLIC_API_URL: assetOrigin,
          INGRESS_SHARED_SECRET: ingressSecret,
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

    let ingressServer;
    t.after(async () => {
      if (ingressServer?.listening) {
        await new Promise((resolve) => ingressServer.close(resolve));
      }
      nextProcess.kill('SIGTERM');
      await Promise.race([once(nextProcess, 'exit'), delay(5_000)]);
      await new Promise((resolve) => apiServer.close(resolve));
      await new Promise((resolve) => assetServer.close(resolve));
    });

    const nextUrl = `http://127.0.0.1:${nextPort}`;
    // The storefront home page fetches catalog data from the upstream API.
    await waitForNext(`${nextUrl}/ru/about`, nextProcess, () =>
      nextLogs.join(''),
    );

    const publicImage = await fetch(
      `${nextUrl}/_next/image?${new URLSearchParams({
        url: `${assetOrigin}/static/demo/banner.png`,
        w: '64',
        q: '75',
      })}`,
      { headers: { Accept: 'image/webp' } },
    );
    assert.equal(publicImage.status, 200, await publicImage.clone().text());
    assert.match(publicImage.headers.get('content-type'), /^image\//);
    assert.ok((await publicImage.arrayBuffer()).byteLength > 0);
    assert.deepEqual(assetRequests, ['/static/demo/banner.png']);

    const internalImage = await fetch(
      `${nextUrl}/_next/image?${new URLSearchParams({
        url: `http://127.0.0.1:${apiPort}/static/demo/banner.png`,
        w: '64',
        q: '75',
      })}`,
    );
    assert.equal(internalImage.status, 400);
    assert.deepEqual(receivedPaths, []);

    for (const locale of ['ru', 'ky', 'en']) {
      const warehouseResponse = await fetch(
        `${nextUrl}/${locale}/warehouse?source=test`,
        { redirect: 'manual' },
      );

      assert.equal(warehouseResponse.status, 308);
      assert.equal(
        warehouseResponse.headers.get('location'),
        `/${locale}/admin/warehouse?source=test`,
      );
    }

    const directResponse = await fetch(`${nextUrl}/api/client-ip`, {
      headers: {
        'X-Real-IP': '203.0.113.42',
        'X-Forwarded-For': '198.51.100.99',
        'X-Ingress-Proxy-Secret': 'caller-supplied-secret',
      },
    });
    assert.equal(directResponse.status, 404);
    assert.deepEqual(receivedForwardedFor, []);

    ingressServer = createTestIngress(nextPort, ingressSecret);
    ingressServer.listen(0, '127.0.0.1');
    await once(ingressServer, 'listening');
    const ingressUrl = `http://127.0.0.1:${ingressServer.address().port}`;

    const response = await fetch(`${ingressUrl}/api/client-ip?source=test`, {
      headers: {
        'X-Real-IP': '203.0.113.42',
        'X-Forwarded-For': '198.51.100.99',
        'X-Ingress-Proxy-Secret': 'caller-supplied-secret',
      },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { path: '/client-ip?source=test' });
    assert.deepEqual(receivedForwardedFor, ['127.0.0.1']);

    const mixedCaseResponse = await fetch(
      `${ingressUrl}/API/static/sample.webp`,
      {
        headers: {
          'X-Real-IP': '203.0.113.42',
          'X-Forwarded-For': '198.51.100.99',
        },
      },
    );
    assert.equal(mixedCaseResponse.status, 404);
    assert.deepEqual(receivedForwardedFor, ['127.0.0.1']);
    assert.deepEqual(receivedPaths, ['/client-ip?source=test']);
  },
);
