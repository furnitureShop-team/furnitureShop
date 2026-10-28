import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma, Role as UserRole, User } from '@prisma/client';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

const publicUserSelect = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  phone: true,
  role: true,
  userType: true,
  companyName: true,
  inn: true,
  okpo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const managedUserSelect = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  role: true,
  userType: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { username } });
  }

  create(data: Prisma.UserCreateInput) {
    return this.prisma.user.create({
      data,
      select: publicUserSelect,
    });
  }

  findPublicById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  findAuthIdentity(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });
  }

  findAllForRoleManagement() {
    return this.prisma.user.findMany({
      select: managedUserSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateManagedRole(id: string, role: Exclude<UserRole, 'ADMIN'>) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });

    if (!target) {
      throw new ResourceNotFoundException('User', id);
    }

    if (target.role === Role.ADMIN) {
      throw new BadRequestException(
        'Administrator roles cannot changed through endpoint',
      );
    }

    return this.prisma.user.update({
      where: { id },
      data: { role },
      select: managedUserSelect,
    });
  }
}
