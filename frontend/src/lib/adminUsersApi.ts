import axiosApi from '@/axios';

export type AdminUserRole = 'USER' | 'MANAGER' | 'ADMIN' | 'WAREHOUSE';

export type AssignableUserRole = 'USER' | 'MANAGER' | 'WAREHOUSE';

export type StaffUserRole = Exclude<AssignableUserRole, 'USER'>;

export type AdminUserType = 'INDIVIDUAL' | 'COMPANY';

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  role: AdminUserRole;
  userType: AdminUserType;
  createdAt: string;
}

export interface ManagedStaffUser extends AdminUser {
  role: StaffUserRole;
  canRevokeStaffAccess: boolean;
}

export interface RoleAssignmentAuditEntry {
  id: string;
  action: 'ROLE_CHANGED' | 'USER_CREATED';
  previousRole: AdminUserRole | null;
  newRole: AdminUserRole;
  createdAt: string;
  actor: Pick<AdminUser, 'id' | 'email' | 'username' | 'displayName'>;
  targetUser: Pick<AdminUser, 'id' | 'email' | 'username' | 'displayName'>;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminUsersQuery {
  page: number;
  limit: number;
  search?: string;
}

export const getAdminUsers = async (query: AdminUsersQuery) => {
  const response = await axiosApi.get<PaginatedResult<ManagedStaffUser>>(
    '/users',
    {
      params: query,
    },
  );

  return response.data;
};

export const getRoleAssignmentAudit = async (query: AdminUsersQuery) => {
  const response = await axiosApi.get<
    PaginatedResult<RoleAssignmentAuditEntry>
  >('/users/role-audit', { params: { page: query.page, limit: query.limit } });

  return response.data;
};

export interface CreateAdminUserInput {
  email: string;
  username: string;
  password: string;
  displayName?: string;
  role: StaffUserRole;
}

export const createAdminUser = async (input: CreateAdminUserInput) => {
  const response = await axiosApi.post<AdminUser>('/users', input);

  return response.data;
};

export const updateAdminUserRole = async (
  id: string,
  role: AssignableUserRole,
) => {
  const response = await axiosApi.patch<AdminUser>(`/users/${id}/role`, {
    role,
  });

  return response.data;
};
