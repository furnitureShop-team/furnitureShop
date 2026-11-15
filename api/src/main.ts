import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import helmet from 'helmet';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getCorsOrigins } from './cors/cors.config.js';

export function parseTrustProxy(
  value: string | undefined,
): boolean | number | string {
  const normalized = value?.trim();

  if (!normalized) {
    return false;
  }

  const lower = normalized.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;

  if (/^\d+$/.test(normalized)) {
    return Number(normalized);
  }

  return normalized;
}

async function bootstrap() {
  const app = await NestFactory.create <NestExpressApplication>(AppModule);

  const corsOrigins = getCorsOrigins();

  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  app.set('trust proxy', trustProxy);

  app.useStaticAssets(join(process.cwd(), 'public'), {
    prefix: '/static/',
  });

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
