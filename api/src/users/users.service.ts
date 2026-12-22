import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma, Role, RoleAssignmentAction } from '@prisma/client';
import bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Role as UserRole, User } from '@prisma/client';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import type { FindManagedUsersDto } from './dto/find-managed-users.dto.js';
import type { CreateManagedUserDto } from './dto/create-managed-user.dto.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';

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
      select: {
        id: true,
        role: true,
        authVersion: true,
      },
    });
  }

  async findAllForRoleManagement({ search, page, limit }: FindManagedUsersDto) {
    const normalizedSearch = search?.trim();
    const where: Prisma.UserWhereInput = normalizedSearch
      ? {
          OR: [
            { email: { contains: normalizedSearch, mode: 'insensitive' } },
            { username: { contains: normalizedSearch, mode: 'insensitive' } },
            {
              displayName: {
                contains: normalizedSearch,
                mode: 'insensitive',
              },
            },
          ],
        }
      : {};
    const pagination = { page, limit };
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: managedUserSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...getPaginationArgs(pagination),
      }),
      this.prisma.user.count({ where }),
    ]);

    return createPaginatedResult(data, total, pagination);
  }

  async findRoleAssignmentAudit({ page, limit }: FindManagedUsersDto) {
    const pagination = { page, limit };
    const [data, total] = await Promise.all([
      this.prisma.roleAssignmentAudit.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          action: true,
          previousRole: true,
          newRole: true,
          createdAt: true,
          actor: {
            select: {
              id: true,
              email: true,
              username: true,
              displayName: true,
            },
          },
          targetUser: {
            select: {
              id: true,
              email: true,
              username: true,
              displayName: true,
            },
          },
        },
        ...getPaginationArgs(pagination),
      }),
      this.prisma.roleAssignmentAudit.count(),
    ]);

    return createPaginatedResult(data, total, pagination);
  }

  async createManagedUser(actorId: string, dto: CreateManagedUserDto) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 bytes');
    }

    const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS || 12);
    if (!Number.isInteger(saltRounds) || saltRounds < 10 || saltRounds > 15) {
      throw new Error(
        'BCRYPT_SALT_ROUNDS must be an integer between 10 and 15',
      );
    }

    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();
    const password = await bcrypt.hash(dto.password, saltRounds);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            username,
            displayName: dto.displayName?.trim(),
            password,
            role: dto.role,
          },
          select: managedUserSelect,
        });

        await tx.roleAssignmentAudit.create({
          data: {
            actorId,
            targetUserId: user.id,
            action: RoleAssignmentAction.USER_CREATED,
            previousRole: null,
            newRole: dto.role,
          },
        });

        return user;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email or username is already in use');
      }
      throw error;
    }
  }

  updateManagedRole(
    actorId: string,
    id: string,
    role: Exclude<UserRole, 'ADMIN'>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { id: true, role: true },
      });

      if (!target) {
        throw new ResourceNotFoundException('User', id);
      }

      if (target.role === Role.ADMIN) {
        throw new BadRequestException(
          'Administrator roles cannot be changed through this endpoint',
        );
      }

      const previousRole = target.role;

      if (previousRole !== role) {
        const updateResult = await tx.user.updateMany({
          where: { id, role: previousRole },
          data: { role },
        });

        if (updateResult.count !== 1) {
          throw new ConflictException(
            'The user role changed before this assignment was applied',
          );
        }

        await tx.roleAssignmentAudit.create({
          data: {
            actorId,
            targetUserId: id,
            action: RoleAssignmentAction.ROLE_CHANGED,
            previousRole,
            newRole: role,
          },
        });
      }

      const updatedUser = await tx.user.findUnique({
        where: { id },
        select: managedUserSelect,
      });

      if (!updatedUser) {
        throw new ResourceNotFoundException('User', id);
      }

      return updatedUser;
    });
  }
}
