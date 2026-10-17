import { Role } from '@prisma/client';
import { IsIn } from 'class-validator';

const assignableRoles = [Role.USER, Role.MANAGER] as const;

export class UpdateUserRoleDto {
  @IsIn(assignableRoles, {
    message: 'role either USER or MANAGER',
  })
  role: (typeof assignableRoles)[number];
}
