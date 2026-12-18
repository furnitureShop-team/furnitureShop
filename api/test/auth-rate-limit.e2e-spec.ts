import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { GoogleIdentityService } from '../src/auth/google-identity.service.js';

const routes = [
  {
    path: '/auth/login',
    limit: 2,
    ttl: 1_000,
    allowedStatus: 401,
  },
  {
    path: '/auth/register',
    limit: 3,
    ttl: 2_000,
    allowedStatus: 201,
  },
  {
    path: '/auth/google',
    limit: 2,
    ttl: 1_000,
    allowedStatus: 200,
  },
] as const;

function createAuthServiceMock() {
  return {
    login: vi
      .fn()
      .mockRejectedValue(
        new UnauthorizedException('Invalid email/username or password'),
      ),
    register: vi.fn().mockResolvedValue({
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      tokenType: 'Bearer',
      user: { id: 'test-user' },
    }),
    loginWithGoogle: vi.fn().mockResolvedValue({
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      tokenType: 'Bearer',
      user: { id: 'test-user' },
    }),
  };
}

describe('Auth rate limits (e2e)', () => {
  let app: INestApplication | undefined;
  let authService: ReturnType<typeof createAuthServiceMock>;
  let now: number;

  beforeEach(async () => {
    vi.stubEnv('AUTH_LOGIN_LIMIT', '2');
    vi.stubEnv('AUTH_LOGIN_TTL_MS', '1000');
    vi.stubEnv('AUTH_REGISTER_LIMIT', '3');
    vi.stubEnv('AUTH_REGISTER_TTL_MS', '2000');

    now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    authService = createAuthServiceMock();

    const googleIdentityService = {
      verifyIdToken: vi.fn().mockResolvedValue({
        googleId: 'google-sub-123',
        email: 'shopper@example.com',
        displayName: 'Shopper',
      }),
    };

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AuthService)
      .useValue(authService)
      .overrideProvider(GoogleIdentityService)
      .useValue(googleIdentityService)
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CategoriesService)
      .useValue({
        findAll: vi.fn().mockResolvedValue([]),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      app = undefined;
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  });

  function submit(
    path: string,
    email = 'shopper@example.com',
    password = 'strong-password',
  ) {
    if (path === '/auth/google') {
      return request(app!.getHttpServer())
        .post(path)
        .send({ idToken: 'test-google-id-token' });
    }

    const payload =
      path === '/auth/register'
        ? { email, username: 'shopper', password }
        : { email, password };

    return request(app!.getHttpServer()).post(path).send(payload);
  }

  function expectThrottled(response: request.Response, path: string) {
    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      statusCode: 429,
      message: 'ThrottlerException: Too Many Requests',
      path,
      timestamp: expect.any(String),
    });
  }

  it.each(routes)(
    '$path enforces its limit and accepts requests after reset',
    async ({ path, limit, ttl, allowedStatus }) => {
      for (let index = 0; index < limit; index++) {
        await submit(path).expect(allowedStatus);
      }

      expectThrottled(await submit(path), path);

      expectThrottled(
        await submit(path, 'another@example.com', 'another-password'),
        path,
      );

      const handler =
        path === '/auth/login'
          ? authService.login
          : path === '/auth/google'
            ? authService.loginWithGoogle
            : authService.register;

      expect(handler).toHaveBeenCalledTimes(limit);

      now += ttl + 1;

      await submit(path).expect(allowedStatus);
      expect(handler).toHaveBeenCalledTimes(limit + 1);
    },
  );

  it('keeps login and registration limits independent', async () => {
    for (const { path, limit, allowedStatus } of routes) {
      for (let index = 0; index < limit; index++) {
        await submit(path).expect(allowedStatus);
      }

      expectThrottled(await submit(path), path);
    }

    now += 1_001;

    await submit('/auth/login').expect(401);
    expectThrottled(await submit('/auth/register'), '/auth/register');

    now += 1_000;

    await submit('/auth/register').expect(201);
  });

  it('does not apply auth limits to non-auth routes', async () => {
    await submit('/auth/login').expect(401);
    await submit('/auth/login').expect(401);
    expectThrottled(await submit('/auth/login'), '/auth/login');

    for (let index = 0; index < 4; index++) {
      await request(app!.getHttpServer()).get('/categories').expect(200);
    }
  });
});
