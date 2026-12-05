import type { NestExpressApplication } from '@nestjs/platform-express';
import { publicAssetsDirectory } from './public-assets.js';

export function configureStaticAssets(app: NestExpressApplication) {
  app.useStaticAssets(publicAssetsDirectory, {
    prefix: '/static/',
  });
}
