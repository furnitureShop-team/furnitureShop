import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

test(
  'production SSR uses runtime internal routing and ingress-verified visitor identity',
  {
    skip: process.env.TASK_240_SSR_TEST !== '1',
    timeout: 90_000,
  },
  async (t) => {
    const received = [];
    const api = createServer((req, res) => {
      received.push({ path: req.url, headers: req.headers });
      const path = new URL(req.url, 'http://api').pathname;
      if (path.startsWith('/products/')) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify(
          path === '/products'
            ? { data: [], total: 0, page: 1, limit: 25, totalPages: 0 }
            : [],
        ),
      );
    });
    api.listen(0, '127.0.0.1');
    await once(api, 'listening');
    t.after(() => new Promise((resolve) => api.close(resolve)));
    const reservation = createServer();
    reservation.listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const ssrSecret = 'runtime-ssr-test-secret-at-least-32-bytes';
    const ingressSecret = 'runtime-ingress-test-secret';
    const next = spawn(
      process.execPath,
      [
        'node_modules/next/dist/bin/next',
        'start',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(port),
      ],
      {
        env: {
          ...process.env,
          API_URL_SERVER: 'http://127.0.0.1:1',
          SSR_API_URL: `http://127.0.0.1:${api.address().port}`,
          SSR_CATALOG_SECRET: ssrSecret,
          INGRESS_SHARED_SECRET: ingressSecret,
          NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let logs = '';
    for (const stream of [next.stdout, next.stderr])
      stream.on('data', (chunk) => {
        logs = (logs + chunk).slice(-12000);
      });
    t.after(async () => {
      if (next.exitCode === null) {
        next.kill();
        await once(next, 'exit');
      }
    });
    const origin = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 60_000;
    while (true) {
      try {
        const response = await fetch(`${origin}/en/about`, {
          signal: AbortSignal.timeout(1500),
        });
        await response.text();
        if (response.ok) break;
      } catch {}
      assert.equal(next.exitCode, null, logs);
      assert.ok(Date.now() < deadline, logs);
      await delay(200);
    }
    received.length = 0;
    for (const ip of ['203.0.113.10', '203.0.113.11', '2001:db8::1']) {
      const response = await fetch(`${origin}/en/catalog`, {
        headers: {
          'x-ingress-proxy-secret': ingressSecret,
          'x-real-ip': ip,
          'x-forwarded-for': '198.51.100.1',
          'x-ssr-client-ip': '198.51.100.2',
          'x-ssr-catalog-secret': 'caller-value',
          cookie: 'session=private',
        },
      });
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(
        !html.includes(ssrSecret),
        'Server secret must not appear in rendered HTML',
      );
      const entry = received.at(-1);
      assert.ok(entry?.path.startsWith('/products?'), logs);
      assert.equal(entry.headers['x-ssr-client-ip'], ip);
      assert.equal(entry.headers['x-ssr-catalog-secret'], ssrSecret);
      assert.equal(entry.headers.cookie, undefined);
      assert.equal(entry.headers['x-forwarded-for'], undefined);
    }
    assert.equal(
      received.length,
      3,
      'Identical URLs from different visitors must not share a persistent fetch cache',
    );
    const home = await fetch(`${origin}/en`, {
      headers: {
        'x-ingress-proxy-secret': ingressSecret,
        'x-real-ip': '203.0.113.12',
      },
    });
    assert.equal(home.status, 200);
    await home.text();
    const paths = received.map((entry) => entry.path.split('?')[0]);
    assert.ok(paths.includes('/categories'), logs);
    assert.ok(paths.includes('/banners'), logs);
    const detail = await fetch(`${origin}/en/catalog/missing`, {
      headers: {
        'x-ingress-proxy-secret': ingressSecret,
        'x-real-ip': '203.0.113.12',
      },
    });
    await detail.text();
    assert.ok(
      received.some((entry) => entry.path.startsWith('/products/missing?')),
      logs,
    );
    for (const entry of received.slice(3)) {
      assert.equal(entry.headers['x-ssr-client-ip'], '203.0.113.12');
      assert.equal(entry.headers['x-ssr-catalog-secret'], ssrSecret);
    }
    for (const headers of [
      {},
      { 'x-ingress-proxy-secret': 'wrong', 'x-real-ip': '203.0.113.99' },
    ]) {
      const response = await fetch(`${origin}/en/catalog`, { headers });
      assert.equal(response.status, 200);
      await response.text();
      assert.equal(received.at(-1).headers['x-ssr-client-ip'], undefined);
      assert.equal(received.at(-1).headers['x-ssr-catalog-secret'], undefined);
    }
    // Use a real TCP proxy to verify the observed peer wins over caller-supplied IPs.
    const ingress = createServer((req, res) => {
      const headers = { ...req.headers };
      delete headers['x-forwarded-for'];
      delete headers['x-ssr-client-ip'];
      delete headers['x-ssr-catalog-secret'];
      headers['x-real-ip'] = req.socket.remoteAddress;
      headers['x-ingress-proxy-secret'] = ingressSecret;
      const outgoing = httpRequest(
        { hostname: '127.0.0.1', port, path: req.url, headers },
        (upstream) => {
          res.writeHead(upstream.statusCode, upstream.headers);
          upstream.pipe(res);
        },
      );
      outgoing.on('error', () => res.writeHead(502).end());
      req.pipe(outgoing);
    });
    ingress.listen(0, '127.0.0.1');
    await once(ingress, 'listening');
    t.after(() => new Promise((resolve) => ingress.close(resolve)));
    for (const ip of ['127.0.0.2', '127.0.0.3']) {
      await new Promise((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: ingress.address().port,
            localAddress: ip,
            path: '/en/catalog',
            headers: {
              'x-real-ip': '203.0.113.99',
              'x-ssr-client-ip': '203.0.113.99',
            },
          },
          (res) => {
            res.resume();
            res.on('end', resolve);
          },
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(received.at(-1).headers['x-ssr-client-ip'], ip);
    }
  },
);
