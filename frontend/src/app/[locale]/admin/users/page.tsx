"use client";

import { useEffect, useState } from "react";
import {
  type AdminUser,
  type AssignableUserRole,
  getAdminUsers,
  updateAdminUserRole,
} from "@/lib/adminUsersApi";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let isCancelled = false;

    getAdminUsers()
      .then((data) => {
        if (!isCancelled) {
          setUsers(data);
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load users:",
          error,
        );

        if (!isCancelled) {
          setError(
            "Failed to load users.",
          );
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  const handleRoleChange = async (
    user: AdminUser,
    role: AssignableUserRole,
  ) => {
    if (user.role === "ADMIN") {
      return;
    }

    try {
      setUpdatingUserId(user.id);
      setError("");
      setSuccess("");

      const updatedUser =
        await updateAdminUserRole(
          user.id,
          role,
        );

      setUsers((currentUsers) =>
        currentUsers.map((currentUser) =>
          currentUser.id === updatedUser.id
            ? updatedUser
            : currentUser,
        ),
      );

      setSuccess(
        `Role for ${updatedUser.email} updated successfully.`,
      );
    } catch (error) {
      console.error(
        "Failed to update user role:",
        error,
      );

      setError(
        "Failed to update user role.",
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">
          Loading users...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          Users
        </h1>

        <p className="mt-2 text-gray-600">
          View users and manage access roles.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">
            {error}
          </p>
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <p className="text-sm text-green-700">
            {success}
          </p>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {users.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            No users found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
              <tr className="border-b border-gray-200 text-left">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  User
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Email
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Type
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Created
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Role
                </th>
              </tr>
              </thead>

              <tbody>
              {users.map((user) => {
                const isAdmin =
                  user.role === "ADMIN";

                const isUpdating =
                  updatingUserId === user.id;

                return (
                  <tr
                    key={user.id}
                    className="border-b border-gray-100 last:border-b-0"
                  >
                    <td className="px-4 py-4">
                      <p className="font-medium text-gray-900">
                        {user.displayName ||
                          user.username}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        @{user.username}
                      </p>
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {user.email}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {user.userType}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {new Date(
                        user.createdAt,
                      ).toLocaleDateString()}
                    </td>

                    <td className="px-4 py-4">
                      {isAdmin ? (
                        <span className="inline-flex rounded-full bg-gray-100 px-3 py-1 text-sm font-medium text-gray-700">
                            ADMIN
                          </span>
                      ) : (
                        <select
                          id={`user-role-${user.id}`}
                          name={`user-role-${user.id}`}
                          value={user.role}
                          disabled={isUpdating}
                          onChange={(event) =>
                            void handleRoleChange(
                              user,
                              event.target
                                .value as AssignableUserRole,
                            )
                          }
                          className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-50"
                        >
                          <option value="USER">
                            USER
                          </option>

                          <option value="MANAGER">
                            MANAGER
                          </option>
                        </select>
                      )}

                      {isUpdating && (
                        <p className="mt-1 text-xs text-gray-500">
                          Saving...
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}