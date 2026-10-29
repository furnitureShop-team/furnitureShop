import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from './prisma.service.js';

describe('PrismaService lifecycle', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      app = undefined;
      vi.restoreAllMocks();
    }
  });

  it('connects on initialization and disconnects on application close', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [PrismaService],
    }).compile();

    app = moduleRef.createNestApplication();

    const service = app.get(PrismaService);

    const connectSpy = vi
      .spyOn(service, '$connect')
      .mockResolvedValue(undefined);

    const disconnectSpy = vi
      .spyOn(service, '$disconnect')
      .mockResolvedValue(undefined);

    await app.init();

    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).not.toHaveBeenCalled();

    await app.close();
    app = undefined;

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});
