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
  'preserves API forwarding and stored product images across origins',
  { timeout: 90_000 },
  async (t) => {
    const production = process.env.TASK_171_PRODUCTION_IMAGE_TEST === '1';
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
      if (request.url === '/static/uploads/products/legacy.png') {
        response.setHeader('content-type', 'image/png');
        response.end(imageBytes);
        return;
      }
      if (request.url.startsWith('/products?')) {
        response.setHeader('content-type', 'application/json');
        response.end(
          JSON.stringify({
            data: [
              {
                id: 'legacy',
                name: 'Task 171 legacy product',
                slug: 'legacy',
                price: '100',
                currency: 'KGS',
                stock: 5,
                category: { id: 'chairs', name: 'Chairs', slug: 'chairs' },
                images: [
                  {
                    id: 'image-1',
                    url: `http://127.0.0.1:${apiPort}/static/uploads/products/legacy.png`,
                    type: 'IMAGE',
                    isMain: true,
                    sortOrder: 0,
                  },
                ],
              },
            ],
            total: 1,
            page: 1,
            limit: 12,
            totalPages: 1,
          }),
        );
        return;
      }
      if (request.url === '/categories') {
        response.setHeader('content-type', 'application/json');
        response.end('[]');
        return;
      }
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
    const nextEnv = {
      ...process.env,
      API_URL_SERVER: `http://127.0.0.1:${apiPort}`,
      PUBLIC_API_URL: assetOrigin,
      INGRESS_SHARED_SECRET: ingressSecret,
      NEXT_TELEMETRY_DISABLED: '1',
    };
    if (production) {
      const build = spawn(
        process.execPath,
        ['node_modules/next/dist/bin/next', 'build'],
        { cwd: frontendDir, env: nextEnv, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let output = '';
      build.stdout.on('data', (chunk) => {
        output += chunk;
      });
      build.stderr.on('data', (chunk) => {
        output += chunk;
      });
      const [code] = await once(build, 'exit');
      assert.equal(code, 0, output);
    }
    const nextLogs = [];
    const nextProcess = spawn(
      process.execPath,
      [
        'node_modules/next/dist/bin/next',
        production ? 'start' : 'dev',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(nextPort),
      ],
      {
        cwd: frontendDir,
        env: nextEnv,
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
    // Wait for Next.js to start. The About page performs a direct
    // server-side API request, which is unrelated to the proxy test.
    await waitForNext(`${nextUrl}/ru/about`, nextProcess, () =>
      nextLogs.join(''),
    );

    // Ignore requests made while rendering the About page.
    receivedForwardedFor.length = 0;
    receivedPaths.length = 0;

    const publicImage = await fetch(
      `${nextUrl}/_next/image?${new URLSearchParams({
        url: `${assetOrigin}/static/demo/banner.png`,
        w: '64',
        q: '75',
      })}`,
      { headers: { Accept: 'image/webp' } },
    );
    if (production) {
      // Keep production SSRF protection: the fixture's public host is a private IP.
      assert.equal(publicImage.status, 400);
      assert.deepEqual(assetRequests, []);
    } else {
      assert.equal(publicImage.status, 200, await publicImage.clone().text());
      assert.match(publicImage.headers.get('content-type'), /^image\//);
      assert.ok((await publicImage.arrayBuffer()).byteLength > 0);
      assert.deepEqual(assetRequests, ['/static/demo/banner.png']);
    }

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

    // Ignore requests made while rendering the About page
    // and checking warehouse redirects.
    receivedForwardedFor.length = 0;
    receivedPaths.length = 0;

    const directResponse = await fetch(`${nextUrl}/api/client-ip`, {
      headers: {
        'X-Real-IP': '203.0.113.42',
        'X-Forwarded-For': '198.51.100.99',
        'X-Ingress-Proxy-Secret': 'caller-supplied-secret',
      },
    });
    assert.equal(directResponse.status, production ? 503 : 404);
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

    const original = `http://127.0.0.1:${apiPort}/static/uploads/products/legacy.png`;
    const catalogue = await fetch(`${nextUrl}/ru/catalog`);
    assert.equal(catalogue.status, 200);
    const html = await catalogue.text();
    const imageTag = html
      .match(/<img\b[^>]*>/g)
      ?.find((tag) => tag.includes('alt="Task 171 legacy product"'));
    assert.ok(
      imageTag,
      'The legacy product must be rendered in the real catalogue',
    );
    assert.ok(imageTag.includes(`src="${original}"`), imageTag);
    assert.ok(
      !imageTag.includes('srcSet=') && !imageTag.includes('/_next/image'),
      imageTag,
    );
    assert.equal((await fetch(original)).status, 200);
  },
);
