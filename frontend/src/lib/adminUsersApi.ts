import axiosApi from "@/axios";

export type AdminUserRole =
  | "USER"
  | "MANAGER"
  | "ADMIN"
  | "WAREHOUSE";

export type AssignableUserRole =
  | "USER"
  | "MANAGER"
  | "WAREHOUSE";

export type AdminUserType =
  | "INDIVIDUAL"
  | "COMPANY";

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  role: AdminUserRole;
  userType: AdminUserType;
  createdAt: string;
}

export const getAdminUsers = async () => {
  const response =
    await axiosApi.get<AdminUser[]>("/users");

  return response.data;
};

export const updateAdminUserRole = async (
  id: string,
  role: AssignableUserRole,
) => {
  const response =
    await axiosApi.patch<AdminUser>(`/users/${id}/role`, { role });

  return response.data;
};
