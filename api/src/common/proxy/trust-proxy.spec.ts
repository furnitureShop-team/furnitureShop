import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test } from '@nestjs/testing';
import { Controller, Get, Req, INestApplication } from '@nestjs/common';
import type { Request } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

@Controller('test-ip')
class TestIpController {
  @Get()
  getIp(@Req() req: Request) {
    return {
      ip: req.ip,
      ips: req.ips,
    };
  }
}

describe('Trusted Proxy Client IP Detection (Task-116 / B-20)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TestIpController],
    }).compile();

    const nestApp = moduleRef.createNestApplication<NestExpressApplication>();
    // Настраиваем 1 доверенный хоп перед приложением (Next.js)
    nestApp.set('trust proxy', 1);
    await nestApp.init();
    app = nestApp;
  });

  afterAll(async () => {
    await app.close();
  });

  it('determines client IP correctly from X-Forwarded-For with single hop', async () => {
    const res = await request(app.getHttpServer())
      .get('/test-ip')
      .set('X-Forwarded-For', '203.0.113.195');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBe('203.0.113.195');
  });

  it('prevents spoofing: trusts only the last proxy and resolves the immediate client IP', async () => {
    const res = await request(app.getHttpServer())
      .get('/test-ip')
      .set('X-Forwarded-For', '198.51.100.1, 203.0.113.195');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBe('203.0.113.195');
  });

  it('falls back to socket address when no X-Forwarded-For is provided', async () => {
    const res = await request(app.getHttpServer()).get('/test-ip');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBeDefined();
    expect(['127.0.0.1', '::ffff:127.0.0.1', '::1']).toContain(res.body.ip);
  });
});
