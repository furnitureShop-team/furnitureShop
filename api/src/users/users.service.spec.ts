import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { UsersService } from './users.service.js';
import type { ManagedStaffRole } from './managed-staff-roles.js';

describe('UsersService role management', () => {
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
    $transaction: vi.fn((callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    ),
  };
  let service: UsersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UsersService(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists staff with safe fields, permissions, search, and pagination', async () => {
    const manager = {
      id: 'manager-id',
      email: 'manager@example.com',
      role: Role.MANAGER,
    };

    prisma.user.findMany.mockResolvedValue([
      {
        ...manager,
        roleChangesReceived: [
          {
            actorId: 'admin-id',
            previousRole: null,
            newRole: Role.MANAGER,
          },
        ],
      },
    ]);

    prisma.user.count.mockResolvedValue(1);

    await expect(
      service.findAllForRoleManagement('admin-id', {
        search: '  MANAGER  ',
        page: 2,
        limit: 10,
      }),
    ).resolves.toEqual({
      data: [
        {
          ...manager,
          canRevokeStaffAccess: true,
        },
      ],
      total: 1,
      page: 2,
      limit: 10,
      totalPages: 1,
    });

    const where = {
      role: {
        in: [Role.MANAGER, Role.WAREHOUSE],
      },
      OR: [
        { email: { contains: 'MANAGER', mode: 'insensitive' } },
        { username: { contains: 'MANAGER', mode: 'insensitive' } },
        { displayName: { contains: 'MANAGER', mode: 'insensitive' } },
      ],
    };

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where,
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        userType: true,
        createdAt: true,
        roleChangesReceived: {
          where: {
            action: 'USER_CREATED',
          },
          select: {
            actorId: true,
            previousRole: true,
            newRole: true,
          },
          take: 2,
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 10,
      take: 10,
    });

    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('returns the latest role changes with actor and target identities', async () => {
    prisma.roleAssignmentAudit.findMany.mockResolvedValue([]);
    prisma.roleAssignmentAudit.count.mockResolvedValue(0);

    await expect(
      service.findRoleAssignmentAudit({ page: 1, limit: 25 }),
    ).resolves.toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
    expect(prisma.roleAssignmentAudit.findMany).toHaveBeenCalledWith({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        action: true,
        previousRole: true,
        newRole: true,
        createdAt: true,
        actor: {
          select: { id: true, email: true, username: true, displayName: true },
        },
        targetUser: {
          select: { id: true, email: true, username: true, displayName: true },
        },
      },
      skip: 0,
      take: 25,
    });
  });

  it.each([
    [Role.MANAGER, Role.WAREHOUSE],
    [Role.WAREHOUSE, Role.MANAGER],
  ])(
    'records the transition from %s to %s atomically',
    async (previousRole, newRole) => {
      const updatedUser = { id: 'user-id', role: newRole };
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'user-id', role: previousRole })
        .mockResolvedValueOnce(updatedUser);
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.roleAssignmentAudit.create.mockResolvedValue({ id: 'audit-id' });

      await expect(
        service.updateManagedRole('admin-id', 'user-id', newRole),
      ).resolves.toEqual(updatedUser);

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-id', role: previousRole },
        data: { role: newRole },
      });
      expect(prisma.roleAssignmentAudit.create).toHaveBeenCalledWith({
        data: {
          action: 'ROLE_CHANGED',
          actorId: 'admin-id',
          targetUserId: 'user-id',
          previousRole,
          newRole,
        },
      });
      expect(prisma.$transaction).toHaveBeenCalledOnce();
    },
  );

  it('creates a managed user and records user creation with the assigned role atomically', async () => {
    const createdUser = {
      id: 'new-user',
      email: 'new@example.com',
      role: Role.WAREHOUSE,
    };
    prisma.user.create.mockResolvedValue(createdUser);
    prisma.roleAssignmentAudit.create.mockResolvedValue({ id: 'audit-id' });

    await expect(
      service.createManagedUser('admin-id', {
        email: ' NEW@example.com ',
        username: ' new-user ',
        password: 'strong-password',
        role: Role.WAREHOUSE,
      }),
    ).resolves.toEqual(createdUser);

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'new@example.com',
          username: 'new-user',
          role: Role.WAREHOUSE,
          password: expect.not.stringMatching('strong-password'),
        }),
      }),
    );
    expect(prisma.user.create.mock.calls[0][0].select).not.toHaveProperty(
      'password',
    );
    expect(prisma.roleAssignmentAudit.create).toHaveBeenCalledWith({
      data: {
        actorId: 'admin-id',
        targetUserId: 'new-user',
        action: 'USER_CREATED',
        previousRole: null,
        newRole: Role.WAREHOUSE,
      },
    });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('does not create a history entry when the role is unchanged', async () => {
    const existingUser = { id: 'user-id', role: Role.WAREHOUSE };
    prisma.user.findUnique
      .mockResolvedValueOnce(existingUser)
      .mockResolvedValueOnce(existingUser);

    await expect(
      service.updateManagedRole('admin-id', 'user-id', Role.WAREHOUSE),
    ).resolves.toEqual(existingUser);

    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
  });

  it.each([Role.USER, Role.ADMIN])(
    'rejects editing a %s account',
    async (role) => {
      prisma.user.findUnique.mockResolvedValue({ id: 'target-id', role });

      await expect(
        service.updateManagedRole('actor-id', 'target-id', Role.MANAGER),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
    },
  );

  it('rejects a USER role in a direct call to create', async () => {
    await expect(
      service.createManagedUser('admin-id', {
        email: 'new@example.com',
        username: 'new-user',
        password: 'strong-password',
        role: Role.USER as ManagedStaffRole,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects changing the acting administrator’s own role', async () => {
    await expect(
      service.updateManagedRole('admin-id', 'admin-id', Role.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([Role.ADMIN, 'UNKNOWN', undefined])(
    'rejects role %s in direct calls to create and update',
    async (invalidRole) => {
      const role = invalidRole as ManagedStaffRole;

      await expect(
        service.createManagedUser('admin-id', {
          email: 'new@example.com',
          username: 'new-user',
          password: 'strong-password',
          role,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.updateManagedRole('admin-id', 'staff-id', role),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
    },
  );

  const creation = {
    actorId: 'admin-id',
    previousRole: null,
    newRole: Role.MANAGER,
  };

  it.each([Role.MANAGER, Role.WAREHOUSE])(
    'revokes %s access and logs after the transaction',
    async (previousRole) => {
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => {});
      const updatedUser = { id: 'staff-id', role: Role.USER };
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'staff-id', role: previousRole })
        .mockResolvedValueOnce(updatedUser);
      prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.roleAssignmentAudit.findMany.mockResolvedValueOnce([creation]);
      prisma.$transaction.mockImplementationOnce(async (callback) => {
        const result = await callback(prisma);
        expect(log).not.toHaveBeenCalled();
        return result;
      });

      await expect(
        service.updateManagedRole('admin-id', 'staff-id', Role.USER),
      ).resolves.toEqual(updatedUser);

      expect(prisma.roleAssignmentAudit.findMany).toHaveBeenCalledWith({
        where: { targetUserId: 'staff-id', action: 'USER_CREATED' },
        select: { actorId: true, previousRole: true, newRole: true },
        take: 2,
      });
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'staff-id', role: previousRole },
        data: { role: Role.USER },
      });
      expect(prisma.roleAssignmentAudit.create).toHaveBeenCalledWith({
        data: {
          action: 'ROLE_CHANGED',
          actorId: 'admin-id',
          targetUserId: 'staff-id',
          previousRole,
          newRole: Role.USER,
        },
      });
      expect(log).toHaveBeenCalledExactlyOnceWith({
        event: 'staff.access_revoked',
        actorId: 'admin-id',
        targetUserId: 'staff-id',
      });
    },
  );

  it.each([
    { reason: 'missing', entries: [] },
    { reason: 'duplicate', entries: [creation, creation] },
    {
      reason: 'other admin',
      entries: [{ ...creation, actorId: 'other-admin' }],
    },
    {
      reason: 'invalid prior role',
      entries: [{ ...creation, previousRole: Role.USER }],
    },
    {
      reason: 'invalid created role',
      entries: [{ ...creation, newRole: Role.ADMIN }],
    },
  ])(
    'rejects revocation with $reason creation history',
    async ({ entries }) => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'staff-id',
        role: Role.MANAGER,
      });
      prisma.roleAssignmentAudit.findMany.mockResolvedValueOnce(entries);

      await expect(
        service.updateManagedRole('admin-id', 'staff-id', Role.USER),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
    },
  );

  it('does not log revocation when the audit write fails', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const failure = new Error('Audit write failed');
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'staff-id',
      role: Role.MANAGER,
    });
    prisma.roleAssignmentAudit.findMany.mockResolvedValueOnce([creation]);
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.roleAssignmentAudit.create.mockRejectedValueOnce(failure);

    await expect(
      service.updateManagedRole('admin-id', 'staff-id', Role.USER),
    ).rejects.toBe(failure);
    expect(log).not.toHaveBeenCalled();
  });

  it('rejects a concurrent role change without writing a misleading audit entry', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      role: Role.WAREHOUSE,
    });
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateManagedRole('admin-id', 'user-id', Role.MANAGER),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
  });

  it('rejects revocation if the staff role changed before the write', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'staff-id',
      role: Role.MANAGER,
    });
    prisma.roleAssignmentAudit.findMany.mockResolvedValueOnce([creation]);
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.updateManagedRole('admin-id', 'staff-id', Role.USER),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('returns 404 when the target user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.updateManagedRole('admin-id', 'missing-id', Role.MANAGER),
    ).rejects.toBeInstanceOf(ResourceNotFoundException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
