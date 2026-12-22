import { IsIn } from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto.js';
import {
  managedStaffRoleMessage,
  managedStaffRoles,
  type ManagedStaffRole,
} from '../managed-staff-roles.js';

export class CreateManagedUserDto extends RegisterDto {
  @IsIn(managedStaffRoles, { message: managedStaffRoleMessage })
  role!: ManagedStaffRole;
}
