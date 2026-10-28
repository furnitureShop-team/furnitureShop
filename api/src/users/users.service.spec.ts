import { Role } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

describe('UsersService role management', () => {
  const prisma = {
    user: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  let service: UsersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UsersService(prisma as unknown as PrismaService);
  });

  it('lists users without password or private contact fields', async () => {
    const users = [
      { id: 'user-id', email: 'user@example.com', role: Role.USER },
    ];
    prisma.user.findMany.mockResolvedValue(users);

    await expect(service.findAllForRoleManagement()).resolves.toEqual(users);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        userType: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('updates a regular user to MANAGER and returns safe fields', async () => {
    const updatedUser = { id: 'user-id', role: Role.MANAGER };
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      role: Role.USER,
    });
    prisma.user.update.mockResolvedValue(updatedUser);

    await expect(
      service.updateManagedRole('user-id', Role.MANAGER),
    ).resolves.toEqual(updatedUser);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { role: Role.MANAGER },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        userType: true,
        createdAt: true,
      },
    });
  });

  it('updates a regular user to WAREHOUSE', async () => {
    const updatedUser = { id: 'user-id', role: Role.WAREHOUSE };
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      role: Role.USER,
    });
    prisma.user.update.mockResolvedValue(updatedUser);

    await expect(
      service.updateManagedRole('user-id', Role.WAREHOUSE),
    ).resolves.toEqual(updatedUser);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { role: Role.WAREHOUSE },
      select: expect.objectContaining({ role: true }),
    });
  });

  it('rejects changing an ADMIN role through this endpoint', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-id',
      role: Role.ADMIN,
    });

    expect(
      service.updateManagedRole('admin-id', Role.USER),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('returns 404 when the target user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    expect(
      service.updateManagedRole('missing-id', Role.MANAGER),
    ).rejects.toBeInstanceOf(ResourceNotFoundException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
