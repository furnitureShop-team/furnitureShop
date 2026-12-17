import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AnalyticsModule } from '../src/analytics/analytics.module.js';
import { FinanceModule } from '../src/finance/finance.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Entries live in April 2031 so other suites do not change the totals.
describe('Finance entries and dashboard settings in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const adminId = randomUUID();
  const tag = `task-finance-${randomUUID()}`;

  beforeAll(async () => {
    // Acts as the signed-in admin.
    const guard = {
      canActivate: (context: ExecutionContext) => {
        context.switchToHttp().getRequest().user = {
          id: adminId,
          role: Role.ADMIN,
        };
        return true;
      },
    };
    const moduleFixture = await Test.createTestingModule({
      imports: [AnalyticsModule, FinanceModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(guard)
      .overrideGuard(RolesGuard)
      .useValue(guard)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.user.create({
      data: {
        id: adminId,
        role: Role.ADMIN,
        email: `${tag}@example.test`,
        username: tag,
        password: 'not-a-real-hash',
      },
    });
  });

  afterAll(async () => {
    try {
      await prisma?.financeEntry.deleteMany({
        where: { description: { startsWith: tag } },
      });
      await prisma?.user.deleteMany({ where: { id: adminId } });
    } finally {
      await app?.close();
    }
  });

  it('creates, lists, updates and deletes entries', async () => {
    const server = app.getHttpServer();

    const rent = await request(server)
      .post('/finance/entries')
      .send({
        type: 'EXPENSE',
        amount: '20000.50',
        description: `${tag} rent`,
        occurredOn: '2031-04-01',
      })
      .expect(201);
    expect(rent.body).toMatchObject({
      type: 'EXPENSE',
      amount: '20000.50',
      occurredOn: '2031-04-01',
      createdBy: { id: adminId },
    });

    await request(server)
      .post('/finance/entries')
      .send({
        type: 'INCOME',
        amount: 5000,
        description: `${tag} showroom rent`,
        occurredOn: '2031-04-02',
      })
      .expect(201);

    await request(server)
      .post('/finance/entries')
      .send({
        type: 'EXPENSE',
        amount: '0',
        description: `${tag} free`,
        occurredOn: '2031-04-02',
      })
      .expect(400);

    const list = await request(server)
      .get('/finance/entries')
      .query({ from: '2031-04-01', to: '2031-04-30' })
      .expect(200);
    expect(list.body.total).toBe(2);
    expect(
      list.body.data.map((entry: { occurredOn: string }) => entry.occurredOn),
    ).toEqual(['2031-04-02', '2031-04-01']);
    expect(list.body.totals).toEqual({
      income: '5000.00',
      expenses: '20000.50',
      balance: '-15000.50',
    });

    const updated = await request(server)
      .patch(`/finance/entries/${rent.body.id}`)
      .send({ amount: '18000' })
      .expect(200);
    expect(updated.body.amount).toBe('18000.00');

    const overview = await request(server)
      .get('/analytics/overview')
      .query({ from: '2031-04-01', to: '2031-04-02' })
      .expect(200);
    expect(overview.body.totals.current).toMatchObject({
      otherIncome: '5000.00',
      expenses: '18000.00',
    });
    expect(
      overview.body.series.map(
        (point: { date: string; otherIncome: string; expenses: string }) => [
          point.date,
          point.otherIncome,
          point.expenses,
        ],
      ),
    ).toEqual([
      ['2031-04-01', '0.00', '18000.00'],
      ['2031-04-02', '5000.00', '0.00'],
    ]);

    await request(server)
      .delete(`/finance/entries/${rent.body.id}`)
      .expect(204);
    await request(server)
      .delete(`/finance/entries/${rent.body.id}`)
      .expect(404);
  });

  it('keeps dashboard settings in the admin profile', async () => {
    const server = app.getHttpServer();

    const initial = await request(server)
      .get('/analytics/preferences')
      .expect(200);
    expect(initial.body.isDefault).toBe(true);

    await request(server)
      .put('/analytics/preferences')
      .send({ kpis: ['netProfit', 'revenue'], widgets: ['financeChart'] })
      .expect(200);

    const saved = await request(server)
      .get('/analytics/preferences')
      .expect(200);
    expect(saved.body).toEqual({
      kpis: ['netProfit', 'revenue'],
      widgets: ['financeChart'],
      isDefault: false,
    });

    await request(server)
      .put('/analytics/preferences')
      .send({ kpis: ['weather'], widgets: [] })
      .expect(400);

    await request(server).delete('/analytics/preferences').expect(200);
    const reset = await request(server)
      .get('/analytics/preferences')
      .expect(200);
    expect(reset.body.isDefault).toBe(true);
  });

  it('breaks down orders of a period', async () => {
    const response = await request(app.getHttpServer())
      .get('/analytics/breakdowns')
      .query({ from: '2031-04-01', to: '2031-04-30', locale: 'ky' })
      .expect(200);

    expect(
      response.body.byPaymentMethod.map((row: { key: string }) => row.key),
    ).toEqual([
      'CASH_ON_DELIVERY',
      'MBANK',
      'O_DENGI',
      'ELKART',
      'BANK_TRANSFER',
    ]);
    expect(response.body.byCustomerType).toHaveLength(2);
  });
});
