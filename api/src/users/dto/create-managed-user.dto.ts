import { Role } from '@prisma/client';
import { IsIn } from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto.js';

const assignableRoles = [Role.USER, Role.MANAGER, Role.WAREHOUSE] as const;

export class CreateManagedUserDto extends RegisterDto {
  @IsIn(assignableRoles, {
    message: 'role must be USER, MANAGER, or WAREHOUSE',
  })
  role!: (typeof assignableRoles)[number];
}
