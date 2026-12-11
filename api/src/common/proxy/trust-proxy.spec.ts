import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test } from '@nestjs/testing';
import {
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
  INestApplication,
} from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { parseTrustProxy } from './trust-proxy.js';

@Controller('test-ip')
class TestIpController {
  @Get()
  getIp(@Req() req: Request) {
    return {
      ip: req.ip,
      ips: req.ips,
    };
  }

  @Post('limited')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  limited(@Req() req: Request) {
    return { ip: req.ip };
  }
}

describe('parseTrustProxy', () => {
  it('defaults to false when TRUST_PROXY is unset or empty', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('   ')).toBe(false);
  });

  it('parses boolean values', () => {
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('TRUE')).toBe(true);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('FALSE')).toBe(false);
  });

  it('rejects hop counts and parses proxy subnets/keywords', () => {
    expect(() => parseTrustProxy('1')).toThrow(/numeric hop counts are unsafe/);
    expect(() => parseTrustProxy('2')).toThrow(/numeric hop counts are unsafe/);
    expect(parseTrustProxy('loopback')).toBe('loopback');
    expect(parseTrustProxy('10.0.0.0/8')).toBe('10.0.0.0/8');
  });
});

describe('Direct requests with default trust proxy (false)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: 100 }],
        }),
      ],
      controllers: [TestIpController],
    }).compile();

    const nestApp = moduleRef.createNestApplication<NestExpressApplication>();
    nestApp.set('trust proxy', parseTrustProxy(undefined));
    await nestApp.init();
    app = nestApp;
  });

  afterAll(async () => {
    await app.close();
  });

  it('ignores client-supplied X-Forwarded-For and uses the socket IP', async () => {
    const res = await request(app.getHttpServer())
      .get('/test-ip')
      .set('X-Forwarded-For', '203.0.113.195');

    expect(res.status).toBe(200);
    expect(res.body.ip).not.toBe('203.0.113.195');
    expect(['127.0.0.1', '::ffff:127.0.0.1', '::1']).toContain(res.body.ip);
    expect(res.body.ips).toEqual([]);
  });

  it('blocks rate-limit bypass via spoofed X-Forwarded-For headers', async () => {
    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '198.51.100.10')
      .expect(201);

    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '198.51.100.11')
      .expect(201);

    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '198.51.100.12')
      .expect(429);
  });
});

describe('Proxied requests with explicit trust proxy (TRUST_PROXY=loopback)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: 100 }],
        }),
      ],
      controllers: [TestIpController],
    }).compile();

    const nestApp = moduleRef.createNestApplication<NestExpressApplication>();
    nestApp.set('trust proxy', parseTrustProxy('loopback'));
    await nestApp.init();
    app = nestApp;
  });

  afterAll(async () => {
    await app.close();
  });

  it('resolves client IP from X-Forwarded-For with a single trusted proxy hop', async () => {
    const res = await request(app.getHttpServer())
      .get('/test-ip')
      .set('X-Forwarded-For', '203.0.113.195');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBe('203.0.113.195');
  });

  it('prevents spoofing by trusting only the rightmost proxy hop', async () => {
    const res = await request(app.getHttpServer())
      .get('/test-ip')
      .set('X-Forwarded-For', '198.51.100.1, 203.0.113.195');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBe('203.0.113.195');
  });

  it('isolates rate limits per real client IP behind a trusted proxy', async () => {
    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '203.0.113.50')
      .expect(201);

    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '203.0.113.50')
      .expect(201);

    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '203.0.113.50')
      .expect(429);

    // Another client behind the same proxy still has its own quota
    await request(app.getHttpServer())
      .post('/test-ip/limited')
      .set('X-Forwarded-For', '203.0.113.51')
      .expect(201);
  });
});
