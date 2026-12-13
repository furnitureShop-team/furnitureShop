import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { Test } from '@nestjs/testing';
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
import { configureApp } from '../configure-app.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AboutController } from './about.controller.js';
import { AboutService } from './about.service.js';

const JWT_SECRET = 'test-secret-for-about-controller';

const users = [
  { id: 'admin-user', role: Role.ADMIN },
  { id: 'manager-user', role: Role.MANAGER },
  { id: 'warehouse-user', role: Role.WAREHOUSE },
  { id: 'customer-user', role: Role.USER },
];

const localizedText = {
  ru: 'Тестовый текст',
  ky: 'Тесттик текст',
  en: 'Test text',
};

const aboutService = {
  findPublic: vi.fn(),
  findForAdmin: vi.fn(),
  updateAbout: vi.fn(),
  createHighlight: vi.fn(),
  updateHighlight: vi.fn(),
  removeHighlight: vi.fn(),
};

const prisma = {
  user: {
    findUnique: vi.fn(),
  },
};

type AdminServiceMethod =
  | 'findForAdmin'
  | 'updateAbout'
  | 'createHighlight'
  | 'updateHighlight'
  | 'removeHighlight';

type ApiMethod = 'get' | 'patch' | 'post' | 'delete';

interface AdminRoute {
  method: ApiMethod;
  path: string;
  expectedStatus: number;
  serviceMethod: AdminServiceMethod;
  payload?: Record<string, unknown>;
}

const adminRoutes: AdminRoute[] = [
  {
    method: 'get',
    path: '/about/admin',
    expectedStatus: 200,
    serviceMethod: 'findForAdmin',
  },
  {
    method: 'patch',
    path: '/about/admin',
    expectedStatus: 200,
    serviceMethod: 'updateAbout',
    payload: {
      title: { ru: 'Новый заголовок' },
    },
  },
  {
    method: 'post',
    path: '/about/admin/highlights',
    expectedStatus: 201,
    serviceMethod: 'createHighlight',
    payload: {
      title: localizedText,
      description: localizedText,
    },
  },
  {
    method: 'patch',
    path: '/about/admin/highlights/highlight-1',
    expectedStatus: 200,
    serviceMethod: 'updateHighlight',
    payload: {
      title: { ru: 'Новое название' },
    },
  },
  {
    method: 'delete',
    path: '/about/admin/highlights/highlight-1',
    expectedStatus: 204,
    serviceMethod: 'removeHighlight',
  },
];

const nonAdminRoles = [Role.USER, Role.MANAGER, Role.WAREHOUSE];

const publicResponse = {
  title: 'О магазине мебели',
  description: 'Описание магазина',
  highlights: [],
};

const adminResponse = {
  id: 'main',
  title: {
    ru: 'О магазине мебели',
    ky: 'Биз жөнүндө',
    en: 'About Our Furniture Store',
  },
  description: {
    ru: 'Описание',
    ky: 'Сүрөттөмө',
    en: 'Description',
  },
  highlights: [],
};

describe('AboutController HTTP API', () => {
  let app: INestApplication;
  let jwt: JwtService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: JWT_SECRET,
          signOptions: {
            expiresIn: '5m',
            algorithm: 'HS256',
          },
          verifyOptions: {
            algorithms: ['HS256'],
          },
        }),
      ],
      controllers: [AboutController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        {
          provide: PrismaService,
          useValue: prisma,
        },
        {
          provide: AboutService,
          useValue: aboutService,
        },
      ],
    }).compile();

    jwt = module.get(JwtService);

    app = module.createNestApplication();
    configureApp(app);

    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    prisma.user.findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) => {
        const user = users.find((item) => item.id === where.id);

        return user
          ? {
              id: user.id,
              role: user.role,
            }
          : null;
      },
    );

    aboutService.findPublic.mockResolvedValue(publicResponse);
    aboutService.findForAdmin.mockResolvedValue(adminResponse);
    aboutService.updateAbout.mockResolvedValue(adminResponse);
    aboutService.createHighlight.mockResolvedValue({
      id: 'highlight-1',
      title: localizedText,
      description: localizedText,
      sortOrder: 0,
    });
    aboutService.updateHighlight.mockResolvedValue({
      id: 'highlight-1',
      title: localizedText,
      description: localizedText,
      sortOrder: 0,
    });
    aboutService.removeHighlight.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  const createToken = async (role: Role): Promise<string> => {
    const user = users.find((item) => item.role === role);

    if (!user) {
      throw new Error(`Test user for role ${role} not found`);
    }

    return jwt.signAsync(
      {
        tokenUse: 'access',
      },
      {
        subject: user.id,
      },
    );
  };

  const sendRequest = (
    method: ApiMethod,
    path: string,
    token?: string,
    payload?: Record<string, unknown>,
  ) => {
    const req = request(app.getHttpServer())[method](path);

    if (token) {
      req.set('Authorization', `Bearer ${token}`);
    }

    if (payload !== undefined) {
      req.send(payload);
    }

    return req;
  };

  const expectNoAdminServiceCalls = () => {
    expect(aboutService.findForAdmin).not.toHaveBeenCalled();
    expect(aboutService.updateAbout).not.toHaveBeenCalled();
    expect(aboutService.createHighlight).not.toHaveBeenCalled();
    expect(aboutService.updateHighlight).not.toHaveBeenCalled();
    expect(aboutService.removeHighlight).not.toHaveBeenCalled();
  };

  describe('public GET /about', () => {
    it('returns Russian content by default without authentication', async () => {
      const response = await request(app.getHttpServer())
        .get('/about')
        .expect(200);

      expect(response.body).toEqual(publicResponse);
      expect(aboutService.findPublic).toHaveBeenCalledOnce();
      expect(aboutService.findPublic).toHaveBeenCalledWith('ru');
    });

    it('returns content in the requested locale', async () => {
      await request(app.getHttpServer()).get('/about?locale=ky').expect(200);

      expect(aboutService.findPublic).toHaveBeenCalledWith('ky');
    });

    it('rejects unsupported locales', async () => {
      await request(app.getHttpServer()).get('/about?locale=de').expect(400);

      expect(aboutService.findPublic).not.toHaveBeenCalled();
    });

    it('does not require authorization for English content', async () => {
      await request(app.getHttpServer()).get('/about?locale=en').expect(200);

      expect(aboutService.findPublic).toHaveBeenCalledWith('en');
    });
  });

  describe('admin endpoints authentication', () => {
    it.each(adminRoutes)(
      'requires authentication for $method $path',
      async ({ method, path, payload }) => {
        await sendRequest(method, path, undefined, payload).expect(401);

        expectNoAdminServiceCalls();
      },
    );

    it.each(
      nonAdminRoles.flatMap((role) =>
        adminRoutes.map((route) => ({
          role,
          ...route,
        })),
      ),
    )(
      'rejects $role from $method $path',
      async ({ role, method, path, payload }) => {
        const token = await createToken(role);

        await sendRequest(method, path, token, payload).expect(403);

        expectNoAdminServiceCalls();
      },
    );

    it.each(adminRoutes)(
      'allows ADMIN to use $method $path',
      async ({ method, path, payload, expectedStatus, serviceMethod }) => {
        const token = await createToken(Role.ADMIN);

        await sendRequest(method, path, token, payload).expect(expectedStatus);

        expect(aboutService[serviceMethod]).toHaveBeenCalledOnce();
      },
    );
  });

  describe('request validation', () => {
    it('rejects unknown translation fields', async () => {
      const token = await createToken(Role.ADMIN);

      await request(app.getHttpServer())
        .patch('/about/admin')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: {
            ru: 'Новый заголовок',
            de: 'Unsupported translation',
          },
        })
        .expect(400);

      expect(aboutService.updateAbout).not.toHaveBeenCalled();
    });

    it('requires all translations when creating a highlight', async () => {
      const token = await createToken(Role.ADMIN);

      await request(app.getHttpServer())
        .post('/about/admin/highlights')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: {
            ru: 'Качество',
          },
          description: localizedText,
        })
        .expect(400);

      expect(aboutService.createHighlight).not.toHaveBeenCalled();
    });

    it('rejects negative highlight sort order', async () => {
      const token = await createToken(Role.ADMIN);

      await request(app.getHttpServer())
        .post('/about/admin/highlights')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: localizedText,
          description: localizedText,
          sortOrder: -1,
        })
        .expect(400);

      expect(aboutService.createHighlight).not.toHaveBeenCalled();
    });
  });
});
