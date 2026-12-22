import { IsIn } from 'class-validator';
import {
  managedRoleUpdateMessage,
  managedRoleUpdateRoles,
  type ManagedRoleUpdate,
} from '../managed-staff-roles.js';

export class UpdateUserRoleDto {
  @IsIn(managedRoleUpdateRoles, { message: managedRoleUpdateMessage })
  role: ManagedRoleUpdate;
}
