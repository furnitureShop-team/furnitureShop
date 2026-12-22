import 'reflect-metadata';
import { Controller, Get, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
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

  type UserFilter = {
    role?: { in: Role[] };
    OR?: Array<Record<string, unknown>>;
  };

  const matchingUsers = ({ role, OR }: UserFilter) => {
    const search = OR?.[0]?.email as { contains?: string } | undefined;
    const value = search?.contains?.toLowerCase();
    return users.filter(
      (user) =>
        (!role || role.in.includes(user.role)) &&
        (!value ||
          user.email.toLowerCase().includes(value) ||
          user.username.toLowerCase().includes(value) ||
          (user.displayName ?? '').toLowerCase().includes(value)),
    );
  };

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
      makeUser('warehouse-user', Role.WAREHOUSE),
      makeUser('manager-user', Role.MANAGER),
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
        skip,
        take,
      }: {
        where: UserFilter;
        skip: number;
        take: number;
      }) =>
        matchingUsers(where)
          .sort(
            (first, second) =>
              second.createdAt.getTime() - first.createdAt.getTime() ||
              first.id.localeCompare(second.id),
          )
          .slice(skip, skip + take)
          .map(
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
              roleChangesReceived: auditEntries
                .filter(
                  (entry) =>
                    entry.targetUserId === id &&
                    entry.action === 'USER_CREATED',
                )
                .slice(0, 2)
                .map(({ actorId, previousRole, newRole }) => ({
                  actorId,
                  previousRole,
                  newRole,
                })),
            }),
          ),
    );
    prisma.user.count.mockImplementation(
      async ({ where }: { where: UserFilter }) => matchingUsers(where).length,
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
    prisma.roleAssignmentAudit.findMany.mockImplementation(
      async ({ where, take }) =>
        auditEntries
          .filter(
            (entry) =>
              !where ||
              (entry.targetUserId === where.targetUserId &&
                entry.action === where.action),
          )
          .slice(0, take)
          .map((entry) => {
            if (where) return entry;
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
    for (const id of ['customer-user', 'manager-user', 'warehouse-user']) {
      await asUser(id).get('/users').expect(403);
      await asUser(id).get('/users/role-audit').expect(403);
      await asUser(id).post('/users').send({}).expect(403);
      await asUser(id)
        .patch('/users/manager-user/role')
        .send({ role: Role.WAREHOUSE })
        .expect(403);
    }
    await request(app.getHttpServer()).post('/users').send({}).expect(401);

    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.roleAssignmentAudit.findMany).not.toHaveBeenCalled();
  });

  it('paginates staff only and orders equal dates by ID', async () => {
    const first = await asUser('admin').get('/users?limit=1').expect(200);
    const second = await asUser('admin')
      .get('/users?page=2&limit=1')
      .expect(200);
    expect(first.body).toMatchObject({
      data: [{ id: 'manager-user', role: Role.MANAGER }],
      total: 2,
      totalPages: 2,
      page: 1,
      limit: 1,
    });
    expect(second.body).toMatchObject({
      data: [{ id: 'warehouse-user', role: Role.WAREHOUSE }],
      total: 2,
      totalPages: 2,
      page: 2,
      limit: 1,
    });
  });

  it.each(['customer-user@example.com', 'admin@example.com'])(
    'excludes a match for %s',
    async (search) => {
      const response = await asUser('admin')
        .get('/users')
        .query({ search })
        .expect(200);
      expect(response.body).toMatchObject({
        data: [],
        total: 0,
        totalPages: 0,
      });
    },
  );

  it.each(Object.values(Role))(
    'rejects role query parameter %s',
    async (role) => {
      await asUser('admin').get('/users').query({ role }).expect(400);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    },
  );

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

  it.each([Role.MANAGER, Role.WAREHOUSE])(
    'creates a %s and records creation in role history',
    async (role) => {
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
          role,
        })
        .expect(201);

      expect(response.body).toMatchObject({
        id: 'new-warehouse',
        email: 'newwarehouse@example.com',
        role,
      });
      expect(response.body).not.toHaveProperty('password');
      expect(auditEntries[0]).toMatchObject({
        actorId: 'admin',
        targetUserId: 'new-warehouse',
        action: 'USER_CREATED',
        previousRole: null,
        newRole: role,
      });
    },
  );

  it.each([Role.USER, Role.ADMIN, 'UNKNOWN', undefined])(
    'rejects creating a user with role %s',
    async (role) => {
      await asUser('admin')
        .post('/users')
        .send({
          email: 'new@example.com',
          username: 'new-user',
          password: 'secure-password',
          role,
        })
        .expect(400);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(auditEntries).toHaveLength(0);
    },
  );

  it('preserves conflict responses for duplicate email or username', async () => {
    prisma.user.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint violation', {
        code: 'P2002',
        clientVersion: Prisma.prismaVersion.client,
      }),
    );

    await asUser('admin')
      .post('/users')
      .send({
        email: 'manager-user@example.com',
        username: 'manager-user',
        password: 'secure-password',
        role: Role.MANAGER,
      })
      .expect(409);
    expect(auditEntries).toHaveLength(0);
  });

  it('records each staff role change and applies it to the same JWT on the next request', async () => {
    const staffSession = asUser('manager-user');
    await staffSession.get('/role-probe/warehouse').expect(403);

    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.WAREHOUSE })
      .expect(200)
      .expect(({ body }) => expect(body.role).toBe(Role.WAREHOUSE));

    expect(auditEntries[0]).toMatchObject({
      actorId: 'admin',
      targetUserId: 'manager-user',
      previousRole: Role.MANAGER,
      newRole: Role.WAREHOUSE,
    });
    await staffSession
      .get('/role-probe/warehouse')
      .expect(200)
      .expect({ allowed: true });

    await asUser('second-admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.MANAGER })
      .expect(200);
    await staffSession.get('/role-probe/warehouse').expect(403);

    const history = await asUser('admin').get('/users/role-audit').expect(200);
    expect(history.body.data).toMatchObject([
      {
        previousRole: Role.WAREHOUSE,
        newRole: Role.MANAGER,
        actor: { id: 'second-admin' },
        targetUser: { id: 'manager-user', email: 'manager-user@example.com' },
      },
      {
        previousRole: Role.MANAGER,
        newRole: Role.WAREHOUSE,
        actor: { id: 'admin' },
      },
    ]);
  });

  it.each([
    ['customer-user', Role.MANAGER],
    ['second-admin', Role.WAREHOUSE],
    ['customer-user', Role.WAREHOUSE],
    ['warehouse-user', Role.ADMIN],
    ['manager-user', 'UNKNOWN'],
  ])('rejects changing account %s to %s', async (id, role) => {
    await asUser('admin').patch(`/users/${id}/role`).send({ role }).expect(400);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(auditEntries).toHaveLength(0);
  });

  it.each([
    ['manager-user', Role.MANAGER],
    ['warehouse-user', Role.WAREHOUSE],
  ])(
    'revokes access for %s and keeps the creation history',
    async (id, role) => {
      const creation = {
        id: 'creation',
        actorId: 'admin',
        targetUserId: id,
        action: 'USER_CREATED',
        previousRole: null,
        newRole: role,
        createdAt: new Date('2026-11-09T10:00:00.000Z'),
      };
      auditEntries.push(creation);
      const response = await asUser('admin')
        .patch(`/users/${id}/role`)
        .send({ role: Role.USER })
        .expect(200);
      expect(response.body).toMatchObject({ id, role: Role.USER });
      expect(auditEntries).toMatchObject([
        {
          actorId: 'admin',
          targetUserId: id,
          action: 'ROLE_CHANGED',
          previousRole: role,
          newRole: Role.USER,
        },
        creation,
      ]);

      const list = await asUser('admin').get('/users').expect(200);
      expect(list.body.total).toBe(1);
      expect(list.body.data).not.toContainEqual(
        expect.objectContaining({ id }),
      );
      await asUser('admin')
        .patch(`/users/${id}/role`)
        .send({ role })
        .expect(400);
      await asUser(id).get('/users').expect(403);
      await asUser(id).get('/role-probe/warehouse').expect(403);
    },
  );

  it('rejects revocation by a different admin and rejects a client-supplied actorId', async () => {
    auditEntries.push({
      actorId: 'second-admin',
      targetUserId: 'manager-user',
      action: 'USER_CREATED',
      previousRole: null,
      newRole: Role.MANAGER,
    });
    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.USER })
      .expect(403);
    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.USER, actorId: 'second-admin' })
      .expect(400);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(auditEntries).toHaveLength(1);
  });

  it('rejects revocation without proven ownership or against the actor’s own account', async () => {
    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.USER })
      .expect(403);
    await asUser('admin')
      .patch('/users/admin/role')
      .send({ role: Role.USER })
      .expect(403);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(auditEntries).toHaveLength(0);
  });

  it('rejects revocation when duplicate creation records agree on the creator', async () => {
    const creation = {
      actorId: 'admin',
      targetUserId: 'manager-user',
      action: 'USER_CREATED',
      previousRole: null,
      newRole: Role.MANAGER,
    };
    auditEntries.push(creation, { ...creation });
    await asUser('admin')
      .patch('/users/manager-user/role')
      .send({ role: Role.USER })
      .expect(403);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(auditEntries).toHaveLength(2);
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
