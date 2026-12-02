import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { getCorsOrigins } from './cors/cors.config.js';
import { configureStaticAssets } from './common/utils/static-assets.js';
import { getPublicApiOrigin } from './common/utils/public-api-url.js';

export function parseTrustProxy(value: string | undefined): boolean | string {
  const normalized = value?.trim();

  if (!normalized) {
    return false;
  }

  const lower = normalized.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;

  if (/^\d+$/.test(normalized)) {
    throw new Error(
      'TRUST_PROXY must identify trusted proxy addresses or networks; numeric hop counts are unsafe',
    );
  }

  return normalized;
}

async function bootstrap() {
  if (existsSync('.env')) loadEnvFile('.env');

  getPublicApiOrigin();

  const corsOrigins = getCorsOrigins();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  app.set('trust proxy', trustProxy);

  configureStaticAssets(app);

  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
    }),
  );

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  configureApp(app);
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  Logger.log(`Application is running on port ${port}`, 'Bootstrap');
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}
