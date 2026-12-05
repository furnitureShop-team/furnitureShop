import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContactsModule } from '../src/contacts/contacts.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Store contacts sortOrder validation (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const allowRequest = { canActivate: () => true };

    const moduleFixture = await Test.createTestingModule({
      imports: [ContactsModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(allowRequest)
      .overrideGuard(RolesGuard)
      .useValue(allowRequest)
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /contacts/admin returns 400 when sortOrder exceeds PostgreSQL INTEGER', async () => {
    const response = await request(app.getHttpServer())
      .post('/contacts/admin')
      .send({
        type: 'PHONE',
        value: '+996700000000',
        sortOrder: 2_147_483_648,
      })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      path: '/contacts/admin',
    });
  });

  it('PATCH /contacts/admin/:id returns 400 when sortOrder exceeds PostgreSQL INTEGER', async () => {
    const response = await request(app.getHttpServer())
      .patch('/contacts/admin/contact-id')
      .send({ sortOrder: 2_147_483_648 })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      path: '/contacts/admin/contact-id',
    });
  });
});
