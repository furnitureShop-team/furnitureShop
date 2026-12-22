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
import { parseTrustProxy } from './common/proxy/trust-proxy.js';
import { getPublicApiOrigin } from './common/utils/public-api-url.js';
import { AppSocketAdapter } from './realtime/socket-adapter.js';

async function bootstrap() {
  if (existsSync('.env')) loadEnvFile('.env');

  getPublicApiOrigin();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const corsOrigins = getCorsOrigins();

  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  app.set('trust proxy', trustProxy);

  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
    }),
  );

  configureStaticAssets(app);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useWebSocketAdapter(new AppSocketAdapter(app, corsOrigins));
  configureApp(app);
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 3001;
  await app.listen(port);

  Logger.log(`Application is running on port ${port}`, 'Bootstrap');
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}
