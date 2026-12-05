import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import filesystem from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { basename } from 'node:path';
import { BannersModule } from '../../dist/banners/banners.module.js';
import { JwtAuthGuard } from '../../dist/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../dist/common/guards/roles.guard.js';
import { configureApp } from '../../dist/configure-app.js';
import { configureStaticAssets } from '../../dist/common/utils/static-assets.js';
import { PrismaService } from '../../dist/prisma/prisma.service.js';

if (
  !process.send ||
  process.env.NODE_ENV !== 'test' ||
  process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL
) {
  throw new Error('This fixture requires IPC and a dedicated test database');
}

let releaseDeletion;
const deletionReleased = new Promise((resolve) => {
  releaseDeletion = resolve;
});
const originalUnlink = filesystem.unlink;
filesystem.unlink = async (path) => {
  if (basename(path) === process.env.TASK171_PAUSE_UNLINK) {
    process.send({ event: 'deleting' });
    await deletionReleased;
  }
  return originalUnlink(path);
};
syncBuiltinESMExports();

const prisma = new PrismaService({ transactionOptions: { timeout: 1000 } });
const module = await Test.createTestingModule({ imports: [BannersModule] })
  .overrideProvider(PrismaService)
  .useValue(prisma)
  .overrideGuard(JwtAuthGuard)
  .useValue({ canActivate: () => true })
  .overrideGuard(RolesGuard)
  .useValue({ canActivate: () => true })
  .compile();
const app = module.createNestApplication();
configureStaticAssets(app);
configureApp(app);
process.on('message', async (message) => {
  if (message === 'release') releaseDeletion();
  if (message === 'stop') {
    releaseDeletion();
    await app.close();
    process.exit(0);
  }
});
await app.listen(0, '127.0.0.1');
process.send({ event: 'ready', port: app.getHttpServer().address().port });
