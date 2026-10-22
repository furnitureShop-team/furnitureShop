import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production' && existsSync('.env.example')) {
    loadEnvFile('.env.example');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableCors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
  });

  configureApp(app);

  app.useStaticAssets(join(process.cwd(), 'public'), {
    prefix: '/static/',
  });

  await app.listen(process.env.PORT ?? 3001);
}

await bootstrap();
