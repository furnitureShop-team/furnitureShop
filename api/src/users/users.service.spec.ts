import { BadRequestException, ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { UsersService } from './users.service.js';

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

  it('lists users with safe fields, case-insensitive search, and shared pagination', async () => {
    const users = [
      { id: 'user-id', email: 'user@example.com', role: Role.USER },
    ];
    prisma.user.findMany.mockResolvedValue(users);
    prisma.user.count.mockResolvedValue(1);

    await expect(
      service.findAllForRoleManagement({
        search: '  USER  ',
        page: 2,
        limit: 10,
      }),
    ).resolves.toEqual({
      data: users,
      total: 1,
      page: 2,
      limit: 10,
      totalPages: 1,
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { email: { contains: 'USER', mode: 'insensitive' } },
          { username: { contains: 'USER', mode: 'insensitive' } },
          { displayName: { contains: 'USER', mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        userType: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 10,
      take: 10,
    });
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ OR: expect.any(Array) }),
    });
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

  it('updates a role and writes the actor, target, and role transition atomically', async () => {
    const updatedUser = { id: 'user-id', role: Role.MANAGER };
    prisma.user.findUnique
      .mockResolvedValueOnce({ id: 'user-id', role: Role.USER })
      .mockResolvedValueOnce(updatedUser);
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.roleAssignmentAudit.create.mockResolvedValue({ id: 'audit-id' });

    await expect(
      service.updateManagedRole('admin-id', 'user-id', Role.MANAGER),
    ).resolves.toEqual(updatedUser);

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-id', role: Role.USER },
      data: { role: Role.MANAGER },
    });
    expect(prisma.roleAssignmentAudit.create).toHaveBeenCalledWith({
      data: {
        action: 'ROLE_CHANGED',
        actorId: 'admin-id',
        targetUserId: 'user-id',
        previousRole: Role.USER,
        newRole: Role.MANAGER,
      },
    });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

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

  it('rejects changing an ADMIN role', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-id',
      role: Role.ADMIN,
    });

    await expect(
      service.updateManagedRole('actor-id', 'admin-id', Role.USER),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
  });

  it('rejects a concurrent role change without writing a misleading audit entry', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      role: Role.USER,
    });
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateManagedRole('admin-id', 'user-id', Role.MANAGER),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.roleAssignmentAudit.create).not.toHaveBeenCalled();
  });

  it('returns 404 when the target user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.updateManagedRole('admin-id', 'missing-id', Role.MANAGER),
    ).rejects.toBeInstanceOf(ResourceNotFoundException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
