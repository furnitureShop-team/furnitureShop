import 'reflect-metadata';
import { Controller, Get, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { configureApp } from '../configure-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

const makeUser = (id: string, role: Role) => ({
  id,
  email: `${id}@example.com`,
  username: id,
  displayName: id === 'warehouse-user' ? 'Warehouse User' : null,
  password: 'must-not-be-returned',
  role,
  authVersion: 0,
  userType: 'INDIVIDUAL',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
});

@Controller('role-probe')
@UseGuards(JwtAuthGuard, RolesGuard)
class RoleAccessProbeController {
  @Get('warehouse')
  @Roles(Role.WAREHOUSE)
  warehouseOnly() {
    return { allowed: true };
  }
}

describe('Users management HTTP API', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let users: ReturnType<typeof makeUser>[];
  let auditEntries: Array<Record<string, unknown>>;

  const prisma = {
    user: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    roleAssignmentAudit: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn((callback: (client: typeof prisma) => unknown) =>
      callback(prisma),
    ),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'task-105-role-management-test-secret',
          signOptions: { expiresIn: '5m' },
        }),
      ],
      controllers: [UsersController, RoleAccessProbeController],
      providers: [
        UsersService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    jwt = module.get(JwtService);
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    users = [
      makeUser('admin', Role.ADMIN),
      makeUser('second-admin', Role.ADMIN),
      makeUser('manager-user', Role.MANAGER),
      makeUser('warehouse-user', Role.WAREHOUSE),
      makeUser('customer-user', Role.USER),
    ];
    auditEntries = [];

    prisma.user.findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        users.find((user) => user.id === where.id) ?? null,
    );
    prisma.user.findMany.mockImplementation(
      async ({
        where,
      }: {
        where?: { OR?: Array<Record<string, unknown>> };
      }) => {
        const search = where?.OR?.[0]?.email as
          { contains?: string } | undefined;
        const value = search?.contains?.toLowerCase();
        const matches = value
          ? users.filter(
              (user) =>
                user.email.toLowerCase().includes(value) ||
                user.username.toLowerCase().includes(value) ||
                (user.displayName ?? '').toLowerCase().includes(value),
            )
          : users;

        return matches.map(
          ({
            id,
            email,
            username,
            displayName,
            role,
            userType,
            createdAt,
          }) => ({
            id,
            email,
            username,
            displayName,
            role,
            userType,
            createdAt,
          }),
        );
      },
    );
    prisma.user.count.mockImplementation(
      async ({
        where,
      }: {
        where?: { OR?: Array<Record<string, unknown>> };
      }) => {
        const search = where?.OR?.[0]?.email as
          { contains?: string } | undefined;
        const value = search?.contains?.toLowerCase();
        return value
          ? users.filter(
              (user) =>
                user.email.toLowerCase().includes(value) ||
                user.username.toLowerCase().includes(value) ||
                (user.displayName ?? '').toLowerCase().includes(value),
            ).length
          : users.length;
      },
    );
    prisma.user.updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: { id: string; role: Role };
        data: { role: Role };
      }) => {
        const target = users.find((user) => user.id === where.id);
        if (!target || target.role !== where.role) {
          return { count: 0 };
        }

        target.role = data.role;
        return { count: 1 };
      },
    );
    prisma.roleAssignmentAudit.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => {
        const entry = {
          id: `audit-${auditEntries.length + 1}`,
          ...data,
          createdAt: new Date('2026-11-10T10:00:00.000Z'),
        };
        auditEntries.unshift(entry);
        return entry;
      },
    );
    prisma.roleAssignmentAudit.findMany.mockImplementation(async () =>
      auditEntries.map((entry) => {
        const actor = users.find((user) => user.id === entry.actorId)!;
        const targetUser = users.find(
          (user) => user.id === entry.targetUserId,
        )!;
        return {
          id: entry.id,
          action: entry.action,
          previousRole: entry.previousRole,
          newRole: entry.newRole,
          createdAt: entry.createdAt,
          actor: {
            id: actor.id,
            email: actor.email,
            username: actor.username,
            displayName: actor.displayName,
          },
          targetUser: {
            id: targetUser.id,
            email: targetUser.email,
            username: targetUser.username,
            displayName: targetUser.displayName,
          },
        };
      }),
    );
    prisma.roleAssignmentAudit.count.mockImplementation(
      async () => auditEntries.length,
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  const token = (userId: string) =>
    jwt.sign({ sub: userId, tokenUse: 'access' });

  const asUser = (userId: string) => {
    const authorization = `Bearer ${token(userId)}`;

    return {
      get: (path: string) =>
        request(app.getHttpServer())
          .get(path)
          .set('Authorization', authorization),
      post: (path: string) =>
        request(app.getHttpServer())
          .post(path)
          .set('Authorization', authorization),
      patch: (path: string) =>
        request(app.getHttpServer())
          .patch(path)
          .set('Authorization', authorization),
    };
  };

  it('requires administrator authorization for user and audit endpoints', async () => {
    await request(app.getHttpServer()).get('/users').expect(401);
    await request(app.getHttpServer()).get('/users/role-audit').expect(401);
    await request(app.getHttpServer())
      .patch('/users/customer-user/role')
      .send({ role: Role.WAREHOUSE })
      .expect(401);
    await asUser('customer-user').get('/users').expect(403);
    await asUser('manager-user').get('/users/role-audit').expect(403);
    await asUser('manager-user')
      .patch('/users/customer-user/role')
      .send({ role: Role.WAREHOUSE })
      .expect(403);
    await request(app.getHttpServer()).post('/users').send({}).expect(401);
    await asUser('manager-user').post('/users').send({}).expect(403);

    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.roleAssignmentAudit.findMany).not.toHaveBeenCalled();
  });

  it('lets admins search users and never returns password fields', async () => {
    const response = await asUser('admin')
      .get('/users?search=WAREHOUSE')
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body).toMatchObject({ total: 1, page: 1, limit: 25 });
    expect(response.body.data[0]).toMatchObject({
      id: 'warehouse-user',
      email: 'warehouse-user@example.com',
      role: Role.WAREHOUSE,
    });
    expect(response.body.data[0]).not.toHaveProperty('password');
    expect(response.body.data[0]).not.toHaveProperty('phone');
  });

  it('rejects an overlong search query', async () => {
    await asUser('admin')
      .get(`/users?search=${'x'.repeat(101)}`)
      .expect(400);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('creates a user with a non-admin role and records creation in role history', async () => {
    prisma.user.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => {
        const created = makeUser('new-warehouse', data.role as Role);
        created.email = data.email as string;
        created.username = data.username as string;
        created.displayName = data.displayName as string;
        users.push(created);
        return {
          id: created.id,
          email: created.email,
          username: created.username,
          displayName: created.displayName,
          role: created.role,
          userType: created.userType,
          createdAt: created.createdAt,
        };
      },
    );

    const response = await asUser('admin')
      .post('/users')
      .send({
        email: 'NewWarehouse@example.com',
        username: 'new-warehouse',
        password: 'secure-password',
        role: Role.WAREHOUSE,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: 'new-warehouse',
      email: 'newwarehouse@example.com',
      role: Role.WAREHOUSE,
    });
    expect(response.body).not.toHaveProperty('password');
    expect(auditEntries[0]).toMatchObject({
      actorId: 'admin',
      targetUserId: 'new-warehouse',
      action: 'USER_CREATED',
      previousRole: null,
      newRole: Role.WAREHOUSE,
    });
  });

  it('records each successful change and applies it to the same JWT on the next request', async () => {
    await asUser('customer-user').get('/role-probe/warehouse').expect(403);

    await asUser('admin')
      .patch('/users/customer-user/role')
      .send({ role: Role.WAREHOUSE })
      .expect(200)
      .expect(({ body }) => expect(body.role).toBe(Role.WAREHOUSE));

    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]).toMatchObject({
      actorId: 'admin',
      targetUserId: 'customer-user',
      previousRole: Role.USER,
      newRole: Role.WAREHOUSE,
    });

    await asUser('customer-user')
      .get('/role-probe/warehouse')
      .expect(200)
      .expect({ allowed: true });

    await asUser('admin')
      .patch('/users/customer-user/role')
      .send({ role: Role.USER })
      .expect(200);

    await asUser('customer-user').get('/role-probe/warehouse').expect(403);

    const history = await asUser('admin').get('/users/role-audit').expect(200);
    expect(history.body.data).toHaveLength(2);
    expect(
      history.body.data.map((entry: { previousRole: Role; newRole: Role }) => [
        entry.previousRole,
        entry.newRole,
      ]),
    ).toEqual([
      [Role.WAREHOUSE, Role.USER],
      [Role.USER, Role.WAREHOUSE],
    ]);
    expect(history.body.data[0]).toMatchObject({
      actor: { id: 'admin', email: 'admin@example.com' },
      targetUser: {
        id: 'customer-user',
        email: 'customer-user@example.com',
      },
    });
  });

  it('prevents editing admin accounts and assigning the ADMIN role', async () => {
    await asUser('admin')
      .patch('/users/second-admin/role')
      .send({ role: Role.USER })
      .expect(400);
    await asUser('admin')
      .patch('/users/customer-user/role')
      .send({ role: Role.ADMIN })
      .expect(400);

    expect(users.find((user) => user.id === 'second-admin')?.role).toBe(
      Role.ADMIN,
    );
    expect(auditEntries).toHaveLength(0);
  });

  it('does not create audit records for unchanged assignments or missing users', async () => {
    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.MANAGER })
      .expect(200);
    await asUser('admin')
      .patch('/users/missing-user/role')
      .send({ role: Role.MANAGER })
      .expect(404);

    expect(auditEntries).toHaveLength(0);
  });
});
