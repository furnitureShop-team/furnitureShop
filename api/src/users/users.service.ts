import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Prisma, Role, RoleAssignmentAction, type User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import type { FindManagedUsersDto } from './dto/find-managed-users.dto.js';
import type { CreateManagedUserDto } from './dto/create-managed-user.dto.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';
import {
  isManagedRoleUpdate,
  isManagedStaffRole,
  managedRoleUpdateMessage,
  managedStaffRoleMessage,
  managedStaffRoles,
  type ManagedRoleUpdate,
} from './managed-staff-roles.js';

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

type StaffCreationAudit = {
  actorId: string;
  previousRole: Role | null;
  newRole: Role;
};

function canRevokeStaffAccess(
  actorId: string,
  targetUserId: string,
  creations: StaffCreationAudit[],
): boolean {
  const [creation] = creations;

  return (
    actorId !== targetUserId &&
    creations.length === 1 &&
    !!creation &&
    creation.actorId === actorId &&
    creation.previousRole === null &&
    isManagedRoleUpdate(creation.newRole)
  );
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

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

  async findAllForRoleManagement(
    actorId: string,
    { search, page, limit }: FindManagedUsersDto,
  ) {
    const normalizedSearch = search?.trim();

    const where: Prisma.UserWhereInput = {
      role: { in: [...managedStaffRoles] },
      ...(normalizedSearch && {
        OR: [
          {
            email: {
              contains: normalizedSearch,
              mode: 'insensitive',
            },
          },
          {
            username: {
              contains: normalizedSearch,
              mode: 'insensitive',
            },
          },
          {
            displayName: {
              contains: normalizedSearch,
              mode: 'insensitive',
            },
          },
        ],
      }),
    };

    const pagination = { page, limit };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          ...managedUserSelect,
          roleChangesReceived: {
            where: {
              action: RoleAssignmentAction.USER_CREATED,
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
        ...getPaginationArgs(pagination),
      }),

      this.prisma.user.count({ where }),
    ]);

    const data = users.map(({ roleChangesReceived, ...user }) => ({
      ...user,
      canRevokeStaffAccess: canRevokeStaffAccess(
        actorId,
        user.id,
        roleChangesReceived,
      ),
    }));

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
    if (!isManagedStaffRole(dto.role)) {
      throw new BadRequestException(managedStaffRoleMessage);
    }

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

  async updateManagedRole(
    actorId: string,
    id: string,
    role: ManagedRoleUpdate,
  ) {
    if (!isManagedRoleUpdate(role)) {
      throw new BadRequestException(managedRoleUpdateMessage);
    }

    if (id === actorId) {
      throw new ForbiddenException('You cannot change your own role');
    }

    const revokesStaffAccess = role === Role.USER;
    const user = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { id: true, role: true },
      });

      if (!target) {
        throw new ResourceNotFoundException('User', id);
      }

      if (!isManagedStaffRole(target.role)) {
        throw new BadRequestException(
          'Only staff roles can be changed through this endpoint',
        );
      }

      if (revokesStaffAccess) {
        const creations = await tx.roleAssignmentAudit.findMany({
          where: {
            targetUserId: id,
            action: RoleAssignmentAction.USER_CREATED,
          },
          select: {
            actorId: true,
            previousRole: true,
            newRole: true,
          },
          take: 2,
        });

        if (!canRevokeStaffAccess(actorId, id, creations)) {
          throw new ForbiddenException(
            'Only the verified creator can revoke staff access',
          );
        }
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

    if (revokesStaffAccess) {
      this.logger.log({
        event: 'staff.access_revoked',
        actorId,
        targetUserId: id,
      });
    }

    return user;
  }
}
