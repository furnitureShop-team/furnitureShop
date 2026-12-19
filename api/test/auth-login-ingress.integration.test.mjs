import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  createNextPortReader,
  readIngressTestDatabase,
  verifyIngressTestDatabase,
} from './auth-login-ingress-support.mjs';

const loopback = '127.0.0.1';
const clientA = '127.0.0.2';
const clientB = '127.0.0.3';
const directClient = '127.0.0.4';
const loginPath = '/auth/login';
const proxyLoginPath = '/api/auth/login';
const secretHeader = 'x-ingress-proxy-secret';
const loginLimit = 2;
const startupTimeout = 45_000;
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const frontendDependencies = join(frontend, 'node_modules');
const runFile = promisify(execFile);

async function listen(server) {
  server.listen(0, loopback);
  await once(server, 'listening');
  return server.address().port;
}

async function closeServer(server) {
  if (!server?.listening) return;

  const closed = new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  server.closeAllConnections();
  await closed;
}

function send(port, localAddress, path, body, headers, signal) {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: loopback,
        port,
        localAddress,
        path,
        method: body === undefined ? 'GET' : 'POST',
        agent: false,
        headers,
        signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      },
      (response) => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => (data += chunk));
        response.on('error', reject);
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: response.headers,
            data,
          });
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

function createIngress(nextPort, secret, observedClients) {
  return createServer((incoming, outgoing) => {
    const peer = incoming.socket.remoteAddress;
    if (incoming.method === 'POST') observedClients.push(peer);

    const headers = { 'x-real-ip': peer, [secretHeader]: secret };
    for (const header of ['content-type', 'content-length']) {
      if (incoming.headers[header]) headers[header] = incoming.headers[header];
    }

    const upstream = request(
      {
        host: loopback,
        port: nextPort,
        path: incoming.url,
        method: incoming.method,
        agent: false,
        headers,
      },
      (response) => {
        outgoing.writeHead(response.statusCode, response.headers);
        response.pipe(outgoing);
      },
    );
    upstream.on('error', () => {
      if (outgoing.headersSent) {
        outgoing.destroy();
        return;
      }
      outgoing.writeHead(502).end();
    });
    outgoing.on('close', () => upstream.destroy());
    incoming.pipe(upstream);
  });
}

async function waitForNext(state, signal, ready) {
  const deadline = Date.now() + startupTimeout;
  while (Date.now() < deadline) {
    if (state.error) throw state.error;
    if (state.process.exitCode !== null || state.process.signalCode !== null) {
      throw new Error('Next.js exited before completing startup');
    }
    const result = await ready();
    if (result) return result;
    await delay(150, undefined, { signal });
  }
  throw new Error('Next.js did not become ready before the deadline');
}

async function stopNext(state) {
  if (!state?.process.pid) return;

  const child = state.process;
  if (child.exitCode !== null || child.signalCode !== null) return;

  if (process.platform === 'win32') {
    await runFile('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      timeout: 5_000,
    });
  } else {
    process.kill(-child.pid, 'SIGTERM');
  }
  if (await Promise.race([state.exited, delay(5_000, false, { ref: false })])) {
    return;
  }
  if (process.platform !== 'win32') {
    process.kill(-child.pid, 'SIGKILL');
    if (
      await Promise.race([state.exited, delay(5_000, false, { ref: false })])
    ) {
      return;
    }
  }
  throw new Error('Next.js process did not exit during cleanup');
}

function postLogin(port, client, path, body, headers, signal) {
  return send(
    port,
    client,
    path,
    body,
    {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
      ...headers,
    },
    signal,
  );
}

function expectAllowed(response, remaining) {
  assert.equal(response.status, 401);
  assert.equal(response.headers['x-ratelimit-limit'], String(loginLimit));
  assert.equal(response.headers['x-ratelimit-remaining'], String(remaining));
}

function expectThrottled(response) {
  assert.equal(response.status, 429);
  assert.match(response.headers['retry-after'] ?? '', /^[1-9]\d*$/);
  const body = JSON.parse(response.data);
  assert.equal(body.statusCode, 429);
  assert.equal(body.message, 'ThrottlerException: Too Many Requests');
  assert.equal(body.path, loginPath);
  assert.ok(Number.isFinite(Date.parse(body.timestamp)));
}

function spoofedHeaders(ip, secret) {
  return {
    'x-forwarded-for': ip,
    'x-real-ip': ip,
    forwarded: 'for=' + ip,
    ...(secret === undefined ? {} : { [secretHeader]: secret }),
  };
}

test(
  'login quotas follow trusted TCP client IPs through Next.js',
  { timeout: 120_000 },
  async (t) => {
    const database = readIngressTestDatabase(process.env);
    await verifyIngressTestDatabase(database);

    const secret = randomBytes(32).toString('hex');
    const wrongSecret = randomBytes(32).toString('hex');
    const payload = JSON.stringify({
      email: 'ingress-' + randomUUID() + '@example.test',
      password: 'disposable-test-password',
    });
    const tempRoot = await realpath(tmpdir());
    const nextRoot = await mkdtemp(join(tempRoot, 'furniture-shop-ingress-'));
    const observedClients = [];
    const apiRequests = [];
    let api;
    let next;
    let ingress;

    t.after(async () => {
      const cleanup = await Promise.allSettled([
        closeServer(ingress),
        stopNext(next),
        api?.close(),
      ]);
      assert.equal(dirname(await realpath(nextRoot)), tempRoot);
      await rm(nextRoot, { recursive: true, force: true, maxRetries: 3 });
      const failures = cleanup.filter((result) => result.status === 'rejected');
      if (failures.length) {
        throw new AggregateError(
          failures.map((failure) => failure.reason),
          'Ingress test cleanup failed',
        );
      }
    });

    try {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = database.url;
      process.env.JWT_SECRET = randomBytes(48).toString('base64url');
      process.env.JWT_REFRESH_SECRET = randomBytes(48).toString('base64url');
      process.env.AUTH_LOGIN_LIMIT = String(loginLimit);
      process.env.AUTH_LOGIN_TTL_MS = '60000';
      process.env.TRUST_PROXY = loopback + '/32';

      await import('reflect-metadata');
      const { NestFactory } = await import('@nestjs/core');
      const { AppModule } = await import('../dist/app.module.js');
      const { configureApp } = await import('../dist/configure-app.js');
      const { parseTrustProxy } =
        await import('../dist/common/proxy/trust-proxy.js');
      api = await NestFactory.create(AppModule, {
        logger: false,
        abortOnError: false,
      });
      api.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));
      api.use((incoming, _outgoing, nextMiddleware) => {
        if (incoming.method === 'POST' && incoming.path === loginPath) {
          apiRequests.push({
            peer: incoming.socket.remoteAddress,
            ip: incoming.ip,
            forwardedFor: incoming.headers['x-forwarded-for'],
            hasPrivateHeaders: ['forwarded', 'x-real-ip', secretHeader].some(
              (header) => incoming.headers[header] !== undefined,
            ),
          });
        }
        nextMiddleware();
      });
      configureApp(api);
      await api.listen(0, loopback);
      const apiPort = api.getHttpServer().address().port;

      for (const entry of [
        'package.json',
        'package-lock.json',
        'next.config.ts',
        'postcss.config.mjs',
        'tsconfig.json',
        'src',
      ]) {
        await cp(join(frontend, entry), join(nextRoot, entry), {
          recursive: true,
        });
      }
      await symlink(
        frontendDependencies,
        join(nextRoot, 'node_modules'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );

      const nextEnv = {
        ...process.env,
        NODE_ENV: 'development',
        NEXT_TELEMETRY_DISABLED: '1',
        FORCE_COLOR: '0',
        API_URL_SERVER: 'http://' + loopback + ':' + apiPort,
        INGRESS_SHARED_SECRET: secret,
      };
      for (const name of [
        'DATABASE_URL',
        'TEST_DATABASE_URL',
        'INGRESS_TEST_DATABASE_NAME',
        'INGRESS_TEST_DATABASE_TOKEN',
        'JWT_SECRET',
        'JWT_REFRESH_SECRET',
        'PGPASSWORD',
      ]) {
        delete nextEnv[name];
      }
      const child = spawn(
        process.execPath,
        [
          join(frontendDependencies, 'next/dist/bin/next'),
          'dev',
          '--webpack',
          '--hostname',
          loopback,
          '--port',
          '0',
        ],
        {
          cwd: nextRoot,
          env: nextEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: process.platform !== 'win32',
          windowsHide: true,
        },
      );
      next = {
        process: child,
        logs: '',
        exited: new Promise((resolve) =>
          child.once('close', () => resolve(true)),
        ),
      };
      child.on('error', (error) => (next.error = error));
      const readNextPort = createNextPortReader();
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding('utf8');
        stream.on('data', (chunk) => {
          next.logs = (next.logs + chunk).slice(-6_000);
        });
      }
      child.stdout.on('data', (chunk) => {
        next.port = readNextPort(chunk);
      });

      const nextPort = await waitForNext(next, t.signal, () => next.port);

      ingress = createIngress(nextPort, secret, observedClients);
      const ingressPort = await listen(ingress);
      t.diagnostic(
        'Loopback listeners: API ' +
          apiPort +
          ', Next.js ' +
          nextPort +
          ', ingress ' +
          ingressPort,
      );
      await waitForNext(next, t.signal, async () => {
        const response = await send(
          ingressPort,
          clientA,
          '/api/categories',
          undefined,
          {},
          t.signal,
        ).catch(() => null);
        return response?.status === 200;
      });

      const login = (port, client, path, headers = {}) =>
        postLogin(port, client, path, payload, headers, t.signal);
      for (const headers of [{}, { [secretHeader]: wrongSecret }]) {
        assert.equal(
          (await login(nextPort, directClient, proxyLoginPath, headers)).status,
          404,
        );
      }
      assert.deepEqual(
        apiRequests,
        [],
        'Next.js must reject invalid ingress credentials before calling NestJS',
      );

      expectAllowed(await login(ingressPort, clientA, proxyLoginPath), 1);
      assert.equal(
        apiRequests.at(-1)?.ip,
        clientA,
        'NestJS must see the observed IP of client A',
      );
      assert.equal(
        apiRequests.at(-1)?.peer,
        loopback,
        'Next.js must connect through the trusted TCP address',
      );
      expectAllowed(await login(ingressPort, clientA, proxyLoginPath), 0);
      expectThrottled(await login(ingressPort, clientA, proxyLoginPath));
      for (const claimedIp of [clientB, '192.0.2.35']) {
        expectThrottled(
          await login(
            ingressPort,
            clientA,
            proxyLoginPath,
            spoofedHeaders(claimedIp, wrongSecret),
          ),
        );
      }

      expectAllowed(await login(ingressPort, clientB, proxyLoginPath), 1);
      expectAllowed(await login(ingressPort, clientB, proxyLoginPath), 0);
      expectThrottled(await login(ingressPort, clientB, proxyLoginPath));
      const expectedClients = [
        clientA,
        clientA,
        clientA,
        clientA,
        clientA,
        clientB,
        clientB,
        clientB,
      ];
      assert.deepEqual(observedClients, expectedClients);
      assert.deepEqual(
        apiRequests,
        expectedClients.map((ip) => ({
          peer: loopback,
          ip,
          forwardedFor: ip,
          hasPrivateHeaders: false,
        })),
      );

      const initialApiRequests = apiRequests.length;
      expectAllowed(
        await login(apiPort, directClient, loginPath, spoofedHeaders(clientA)),
        1,
      );
      expectAllowed(
        await login(
          apiPort,
          directClient,
          loginPath,
          spoofedHeaders(clientB, wrongSecret),
        ),
        0,
      );
      expectThrottled(
        await login(
          apiPort,
          directClient,
          loginPath,
          spoofedHeaders('192.0.2.44', secret),
        ),
      );
      assert.deepEqual(
        apiRequests
          .slice(initialApiRequests)
          .map(({ peer, ip }) => ({ peer, ip })),
        Array.from({ length: 3 }, () => ({
          peer: directClient,
          ip: directClient,
        })),
      );
      t.diagnostic(
        'A and B: 401, 401, 429 each; forged ingress requests: 429; direct NestJS: 401, 401, 429; direct Next.js development: 404 twice',
      );
    } catch (error) {
      if (next?.logs) t.diagnostic(next.logs.replaceAll(secret, '[redacted]'));
      throw error;
    }
  },
);
