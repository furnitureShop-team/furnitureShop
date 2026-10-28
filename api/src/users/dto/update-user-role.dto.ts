import { Role } from '@prisma/client';
import { IsIn } from 'class-validator';

const assignableRoles = [Role.USER, Role.MANAGER, Role.WAREHOUSE] as const;

export class UpdateUserRoleDto {
  @IsIn(assignableRoles, {
    message: 'role must be USER, MANAGER, or WAREHOUSE',
  })
  role: (typeof assignableRoles)[number];
}
