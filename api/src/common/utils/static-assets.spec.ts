import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { configureStaticAssets } from './static-assets.js';

@Module({})
class StaticAssetsTestModule {}

describe('static assets', () => {
  let app: NestExpressApplication;
  let originalWorkingDirectory: string;
  let temporaryWorkingDirectory: string;

  beforeAll(async () => {
    originalWorkingDirectory = process.cwd();
    temporaryWorkingDirectory = await mkdtemp(
      join(tmpdir(), 'api-static-assets-'),
    );
    process.chdir(temporaryWorkingDirectory);

    try {
      app = await NestFactory.create<NestExpressApplication>(
        StaticAssetsTestModule,
        { logger: false },
      );
      configureStaticAssets(app);
      await app.listen(0, '127.0.0.1');
    } catch (error) {
      process.chdir(originalWorkingDirectory);
      await rm(temporaryWorkingDirectory, { recursive: true, force: true });
      throw error;
    }
  });

  afterAll(async () => {
    await app?.close();
    process.chdir(originalWorkingDirectory);
    await rm(temporaryWorkingDirectory, { recursive: true, force: true });
  });

  it('serves packaged demo files when launched outside the API directory', async () => {
    const response = await request(app.getHttpServer())
      .get('/static/demo/sofa.webp')
      .expect(200)
      .expect('Content-Type', /image\/webp/);

    expect(response.body.length).toBeGreaterThan(0);
  });
});
