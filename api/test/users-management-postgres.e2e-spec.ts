import {
  BadRequestException,
  Logger,
  type INestApplication,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role, RoleAssignmentAction } from '@prisma/client';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AppModule } from '../src/app.module.js';
import { REFRESH_COOKIE } from '../src/auth/auth.controller.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Users management on PostgreSQL', () => {
  const prisma = new PrismaClient();
  const fixtureIds: string[] = [];
  const password = 'task200-fixture-password';
  let app: INestApplication;
  let jwt: JwtService;
  let adminId: string;
  let passwordHash: string;
  let failAuditFor: string | undefined;
  let beforeRoleWrite: ((id: string) => Promise<void>) | undefined;

  const instrumentedPrisma = prisma.$extends({
    query: {
      roleAssignmentAudit: {
        async create({ args, query }) {
          const entry = await query(args);
          if (
            entry.targetUserId === failAuditFor &&
            entry.action === RoleAssignmentAction.ROLE_CHANGED &&
            entry.newRole === Role.USER
          ) {
            throw new BadRequestException(
              'Injected failure after audit insert',
            );
          }
          return entry;
        },
      },
      user: {
        async updateMany({ args, query }) {
          if (typeof args.where?.id === 'string') {
            await beforeRoleWrite?.(args.where.id);
          }
          return query(args);
        },
      },
    },
  });

  beforeAll(async () => {
    await prisma.$connect();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(instrumentedPrisma)
      .compile();
    jwt = module.get(JwtService);
    app = module.createNestApplication();
    configureApp(app);
    await app.init();

    passwordHash = await bcrypt.hash(password, 10);
    const username = randomUUID();
    const admin = await prisma.user.create({
      data: {
        username,
        email: username + '@example.test',
        password: passwordHash,
        role: Role.ADMIN,
      },
      select: { id: true },
    });
    adminId = admin.id;
    fixtureIds.push(adminId);
  });

  afterEach(() => {
    failAuditFor = undefined;
    beforeRoleWrite = undefined;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      if (fixtureIds.length > 0) {
        await prisma.$transaction([
          prisma.roleAssignmentAudit.deleteMany({
            where: { targetUserId: { in: fixtureIds } },
          }),
          prisma.user.deleteMany({ where: { id: { in: fixtureIds } } }),
        ]);
      }
    } finally {
      try {
        await app?.close();
      } finally {
        await prisma.$disconnect();
      }
    }
  });

  const http = () => request(app.getHttpServer());
  const adminAuthorization = () =>
    'Bearer ' + jwt.sign({ sub: adminId, tokenUse: 'access' });
  const setRole = (id: string, role: Role) =>
    http()
      .patch('/users/' + id + '/role')
      .set('Authorization', adminAuthorization())
      .send({ role });
  const readAudit = (targetUserId: string) =>
    prisma.roleAssignmentAudit.findMany({
      where: { targetUserId },
      orderBy: { id: 'asc' },
    });

  async function createManager() {
    const username = randomUUID();
    const manager = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          email: username + '@example.test',
          password: passwordHash,
          role: Role.MANAGER,
        },
        select: { id: true, email: true },
      });
      await tx.roleAssignmentAudit.create({
        data: {
          actorId: adminId,
          targetUserId: user.id,
          action: RoleAssignmentAction.USER_CREATED,
          previousRole: null,
          newRole: Role.MANAGER,
        },
      });
      return user;
    });
    fixtureIds.push(manager.id);
    return manager;
  }

  it('rolls back the role and inserted audit on failure without logging success', async () => {
    const { id } = await createManager();
    await setRole(id, Role.WAREHOUSE).expect(200);
    await setRole(id, Role.MANAGER).expect(200);
    const previousAudit = await readAudit(id);
    expect(previousAudit).toHaveLength(3);
    failAuditFor = id;
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    const response = await setRole(id, Role.USER).expect(400);
    expect(response.body.message).toBe('Injected failure after audit insert');
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      role: Role.MANAGER,
    });
    expect(await readAudit(id)).toEqual(previousAudit);
    expect(log).not.toHaveBeenCalled();
  });

  it('revokes staff access on the old session while retaining the account and audit', async () => {
    const { id, email } = await createManager();
    const previousAudit = await readAudit(id);
    const login = await http()
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    const oldAccess = 'Bearer ' + login.body.accessToken;
    const cookies = [login.headers['set-cookie']].flat();
    const refreshCookie = cookies.find((cookie) =>
      cookie?.startsWith(REFRESH_COOKIE + '='),
    );
    expect(refreshCookie).toBeDefined();
    expect(jwt.decode(login.body.accessToken)).toMatchObject({
      sub: id,
      role: Role.MANAGER,
    });
    await http().get('/orders').set('Authorization', oldAccess).expect(200);

    const demoted = await setRole(id, Role.USER).expect(200);
    expect(demoted.body).toMatchObject({ id, role: Role.USER });
    const listing = await http()
      .get('/users')
      .set('Authorization', adminAuthorization())
      .query({ search: email })
      .expect(200);
    expect(listing.body).toMatchObject({ data: [], total: 0 });
    await http().get('/orders').set('Authorization', oldAccess).expect(403);

    const refresh = await http()
      .post('/auth/refresh')
      .set('Cookie', refreshCookie?.split(';')[0] ?? '')
      .expect(201);
    expect(jwt.decode(refresh.body.accessToken)).toMatchObject({
      sub: id,
      role: Role.USER,
    });
    const newAccess = 'Bearer ' + refresh.body.accessToken;
    await http().get('/orders').set('Authorization', newAccess).expect(403);
    await http().get('/cart').set('Authorization', newAccess).expect(200);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      id,
      email,
      role: Role.USER,
    });

    const history = await readAudit(id);
    expect(history).toHaveLength(previousAudit.length + 1);
    expect(history).toEqual(
      expect.arrayContaining([
        ...previousAudit,
        expect.objectContaining({
          actorId: adminId,
          targetUserId: id,
          action: RoleAssignmentAction.ROLE_CHANGED,
          previousRole: Role.MANAGER,
          newRole: Role.USER,
        }),
      ]),
    );
  });

  it('commits exactly one of two competing revocations', async () => {
    const { id } = await createManager();
    const previousAudit = await readAudit(id);
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    let release!: () => void;
    const bothReady = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ready = 0;
    let barrierTimedOut = false;
    beforeRoleWrite = async (targetId) => {
      if (targetId === id) {
        ready++;
        if (ready === 2) release();
        await bothReady;
      }
    };

    const timeout = setTimeout(() => {
      barrierTimedOut = true;
      release();
    }, 3_000);
    try {
      const responses = await Promise.all([
        setRole(id, Role.USER),
        setRole(id, Role.USER),
      ]);
      expect(barrierTimedOut).toBe(false);
      expect(ready).toBe(2);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    } finally {
      clearTimeout(timeout);
      release();
    }

    const history = await readAudit(id);
    expect(history).toHaveLength(previousAudit.length + 1);
    expect(history).toEqual(
      expect.arrayContaining([
        ...previousAudit,
        expect.objectContaining({
          actorId: adminId,
          targetUserId: id,
          action: RoleAssignmentAction.ROLE_CHANGED,
          previousRole: Role.MANAGER,
          newRole: Role.USER,
        }),
      ]),
    );
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ role: Role.USER });
    expect(log).toHaveBeenCalledExactlyOnceWith({
      event: 'staff.access_revoked',
      actorId: adminId,
      targetUserId: id,
    });
  });
});
