import { Role } from '@prisma/client';

export const managedStaffRoles = [Role.MANAGER, Role.WAREHOUSE] as const;
export type ManagedStaffRole = (typeof managedStaffRoles)[number];
export const managedStaffRoleMessage = 'role must be MANAGER or WAREHOUSE';

export const managedRoleUpdateRoles = [
  ...managedStaffRoles,
  Role.USER,
] as const;
export type ManagedRoleUpdate = (typeof managedRoleUpdateRoles)[number];
export const managedRoleUpdateMessage =
  'role must be MANAGER, WAREHOUSE, or USER';

export function isManagedStaffRole(role: unknown): role is ManagedStaffRole {
  return managedStaffRoles.some((staffRole) => staffRole === role);
}

export function isManagedRoleUpdate(role: unknown): role is ManagedRoleUpdate {
  return managedRoleUpdateRoles.some((allowedRole) => allowedRole === role);
}
