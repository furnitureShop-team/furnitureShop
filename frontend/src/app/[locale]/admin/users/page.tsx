'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import axios from 'axios';
import { CustomSelect } from '@/components/CustomSelect';
import {
  Modal,
  secondaryButtonClass,
  dangerButtonClass,
} from '@/components/AdminAnalytics/Modal';
import { PaginationControls } from '@/components/PaginationControls';
import { SearchHighlight } from '@/components/SearchHighlight';
import {
  type AdminUser,
  type AdminUserRole,
  type RoleAssignmentAuditEntry,
  type ManagedStaffUser,
  type StaffUserRole,
  createAdminUser,
  getAdminUsers,
  getRoleAssignmentAudit,
  updateAdminUserRole,
} from '@/lib/adminUsersApi';
import { formatDate } from '@/lib/format';

const FIXED_ROLES: AdminUserRole[] = ['ADMIN', 'MANAGER', 'WAREHOUSE', 'USER'];
const STAFF_ROLES: StaffUserRole[] = ['MANAGER', 'WAREHOUSE'];
const PAGE_SIZE = 25;
type AdminUsersTab = 'assignments' | 'roles' | 'history';

interface PendingRoleChange {
  user: ManagedStaffUser;
  newRole: StaffUserRole;
}

export default function AdminUsersPage() {
  const t = useTranslations('AdminUsers');
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<AdminUsersTab>('assignments');
  const [users, setUsers] = useState<ManagedStaffUser[]>([]);
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(0);
  const [userTotal, setUserTotal] = useState(0);
  const [auditEntries, setAuditEntries] = useState<RoleAssignmentAuditEntry[]>(
    [],
  );
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loadedUsersQueryKey, setLoadedUsersQueryKey] = useState('');
  const [usersReloadKey, setUsersReloadKey] = useState(0);
  const [usersRefreshWarning, setUsersRefreshWarning] = useState('');
  const [loadedAuditQueryKey, setLoadedAuditQueryKey] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingRoleChange | null>(
    null,
  );
  const [pendingRevoke, setPendingRevoke] = useState<ManagedStaffUser | null>(
    null,
  );
  const [error, setError] = useState('');
  const [usersLoadError, setUsersLoadError] = useState('');
  const [auditError, setAuditError] = useState('');
  const [success, setSuccess] = useState('');
  const [createForm, setCreateForm] = useState({
    email: '',
    username: '',
    displayName: '',
    password: '',
    role: 'MANAGER' as StaffUserRole,
  });
  const usersQueryKey = `${debouncedSearch}:${userPage}`;
  const auditQueryKey = String(auditPage);
  const isLoading =
    activeTab === 'assignments' && loadedUsersQueryKey !== usersQueryKey;
  const isAuditLoading =
    activeTab === 'history' && loadedAuditQueryKey !== auditQueryKey;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setUserPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (activeTab !== 'assignments') return;
    let cancelled = false;
    getAdminUsers({
      page: userPage,
      limit: PAGE_SIZE,
      search: debouncedSearch || undefined,
    })
      .then((result) => {
        if (cancelled) return;
        setUsers(result.data);
        setUserTotal(result.total);
        setUserTotalPages(result.totalPages);
        setLoadedUsersQueryKey(usersQueryKey);
        setUsersRefreshWarning('');
        setUsersLoadError('');
        const lastPage = Math.max(1, result.totalPages);

        if (userPage > lastPage) {
          setUserPage(lastPage);
        }
      })
      .catch((requestError: unknown) => {
        console.error('Failed to load managed users:', requestError);
        if (!cancelled) {
          if (usersReloadKey > 0) {
            setUsersLoadError('');
            setUsersRefreshWarning(t('usersRefreshWarning'));
          } else {
            setUsersLoadError(t('loadError'));
          }
          setLoadedUsersQueryKey(usersQueryKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, debouncedSearch, userPage, usersQueryKey, usersReloadKey, t]);

  useEffect(() => {
    if (activeTab !== 'history') return;
    let cancelled = false;
    getRoleAssignmentAudit({ page: auditPage, limit: PAGE_SIZE })
      .then((result) => {
        if (cancelled) return;
        setAuditEntries(result.data);
        setAuditTotalPages(result.totalPages);
        setLoadedAuditQueryKey(auditQueryKey);
        setAuditError('');
        if (result.totalPages > 0 && auditPage > result.totalPages) {
          setAuditPage(result.totalPages);
        }
      })
      .catch((requestError: unknown) => {
        console.error('Failed to load role assignment history:', requestError);
        if (!cancelled) {
          setAuditError(t('auditLoadError'));
          setLoadedAuditQueryKey(auditQueryKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, auditPage, auditQueryKey, t]);

  const refreshAudit = async () => {
    try {
      const result = await getRoleAssignmentAudit({
        page: 1,
        limit: PAGE_SIZE,
      });
      setAuditPage(1);
      setAuditEntries(result.data);
      setAuditTotalPages(result.totalPages);
      setAuditError('');
      setLoadedAuditQueryKey('1');
    } catch (requestError: unknown) {
      console.error('Failed to refresh role assignment history:', requestError);
      setAuditError(t('auditRefreshError'));
    }
  };

  const handleRoleChange = async () => {
    if (!pendingChange || isSaving) return;

    const { user, newRole } = pendingChange;

    try {
      setIsSaving(true);
      setError('');
      setSuccess('');

      const updatedUser = await updateAdminUserRole(user.id, newRole);

      setUsers((current) =>
        current.map((item) =>
          item.id === updatedUser.id
            ? { ...item, ...updatedUser, role: newRole }
            : item,
        ),
      );

      setSuccess(
        t('roleUpdated', {
          email: updatedUser.email,
          role: t(`roles.${updatedUser.role}`),
        }),
      );

      setPendingChange(null);

      await refreshAudit();
    } catch (requestError: unknown) {
      console.error('Failed to update user role:', requestError);

      setPendingChange(null);
      setError(t('roleUpdateError'));
    } finally {
      setIsSaving(false);
    }
  };

  const getRevokeErrorMessage = (requestError: unknown): string => {
    if (!axios.isAxiosError(requestError)) {
      return t('revokeError');
    }

    const status = requestError.response?.status;

    switch (status) {
      case 403:
        return t('revokeForbidden');

      case 404:
        return t('revokeNotFound');

      case 400:
      case 409:
        return t('revokeConflict');

      default:
        return t('revokeError');
    }
  };

  const handleRevokeStaffAccess = async () => {
    if (!pendingRevoke || !pendingRevoke.canRevokeStaffAccess || isSaving) {
      return;
    }

    const target = pendingRevoke;

    try {
      setIsSaving(true);
      setError('');
      setSuccess('');

      await updateAdminUserRole(target.id, 'USER');
    } catch (requestError: unknown) {
      console.error('Failed to revoke staff access:', requestError);

      if (
        axios.isAxiosError(requestError) &&
        requestError.response?.status === 403
      ) {
        setUsers((current) =>
          current.map((item) =>
            item.id === target.id
              ? { ...item, canRevokeStaffAccess: false }
              : item,
          ),
        );
      }

      setError(getRevokeErrorMessage(requestError));
      setPendingRevoke(null);

      return;
    } finally {
      setIsSaving(false);
    }

    setUsers((current) => current.filter((item) => item.id !== target.id));

    setUserTotal((current) => Math.max(0, current - 1));

    setPendingRevoke(null);

    setSuccess(
      t('revokeSuccess', {
        email: target.email,
      }),
    );

    setLoadedUsersQueryKey('');
    setUsersRefreshWarning('');
    setUsersReloadKey((current) => current + 1);

    void refreshAudit();
  };

  const getCreateErrorMessage = (requestError: unknown) => {
    if (!axios.isAxiosError<{ message?: unknown }>(requestError)) {
      return t('createError');
    }
    if (requestError.response?.status === 409) return t('createConflict');
    if (requestError.response?.status === 400) {
      const message = requestError.response.data?.message;
      const messages = (Array.isArray(message) ? message : [message]).filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      );
      return messages.length
        ? t('createValidation', { details: messages.join('; ') })
        : t('createValidationFallback');
    }
    return t('createError');
  };

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    let created: AdminUser;
    try {
      setIsSaving(true);
      setError('');
      setSuccess('');
      created = await createAdminUser({
        ...createForm,
        displayName: createForm.displayName.trim() || undefined,
      });
    } catch (requestError: unknown) {
      console.error('Failed to create managed user:', requestError);
      setError(getCreateErrorMessage(requestError));
      return;
    } finally {
      setIsSaving(false);
    }
    setCreateForm({
      email: '',
      username: '',
      displayName: '',
      password: '',
      role: 'MANAGER',
    });
    setShowCreateForm(false);
    setUserPage(1);
    setDebouncedSearch('');
    setSearch('');
    setSuccess(
      t('userCreated', {
        email: created.email,
        role: t(`roles.${created.role}`),
      }),
    );
    setLoadedUsersQueryKey('');
    setUsersRefreshWarning('');
    setUsersReloadKey((current) => current + 1);
    void refreshAudit();
  };

  const formatAuditDate = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(date));

  const tabs: { id: AdminUsersTab; label: string }[] = [
    { id: 'assignments', label: t('tabs.assignments') },
    { id: 'roles', label: t('tabs.roles') },
    { id: 'history', label: t('tabs.history') },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-[1.75rem]">
          {t('title')}
        </h1>
        <p className="mt-2 max-w-3xl text-gray-600">{t('description')}</p>
      </header>

      {error && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}
      {usersLoadError && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {usersLoadError}
        </div>
      )}
      {success && (
        <div
          className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          role="status"
          aria-live="polite"
        >
          {success}
        </div>
      )}

      {usersRefreshWarning && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p>{usersRefreshWarning}</p>
          <button
            type="button"
            disabled={isLoading}
            className="mt-2 font-semibold underline disabled:opacity-50"
            onClick={() => {
              setActiveTab('assignments');
              setUsersRefreshWarning('');
              setLoadedUsersQueryKey('');
              setUsersReloadKey((current) => current + 1);
            }}
          >
            {t('retryUsersRefresh')}
          </button>
        </div>
      )}

      <div
        role="tablist"
        aria-label={t('tabs.label')}
        className="grid grid-cols-1 gap-1.5 rounded-2xl border border-gray-200 bg-gray-100 p-1.5 shadow-inner sm:grid-cols-3"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`users-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`users-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition sm:px-4 ${activeTab === tab.id ? 'bg-white text-gray-950 shadow-sm ring-1 ring-black/5' : 'text-gray-600 hover:bg-white/70 hover:text-gray-950'}`}
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${activeTab === tab.id ? 'bg-amber-500' : 'bg-gray-300'}`}
            />
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id={`users-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`users-tab-${activeTab}`}
      >
        {activeTab === 'roles' && (
          <section className="space-y-4" aria-labelledby="role-catalog-title">
            <div>
              <h2
                id="role-catalog-title"
                className="text-xl font-semibold text-gray-900"
              >
                {t('roleCatalog.title')}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                {t('roleCatalog.fixedNotice')}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {FIXED_ROLES.map((role) => (
                <article
                  key={role}
                  className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 font-bold text-amber-800">
                      {t(`roles.${role}`).slice(0, 1)}
                    </span>
                    <h3 className="font-semibold text-gray-900">
                      {t(`roles.${role}`)}
                    </h3>
                  </div>
                  <p className="mt-4 text-sm leading-6 text-gray-600">
                    {t(`roleCatalog.${role}.description`)}
                  </p>
                  <p className="mt-3 border-t border-gray-100 pt-3 text-xs font-medium leading-5 text-gray-700">
                    {t(`roleCatalog.${role}.actions`)}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'assignments' && (
          <section
            className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"
            aria-labelledby="user-assignments-title"
          >
            <div className="flex flex-col gap-4 border-b border-gray-200 p-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2
                  id="user-assignments-title"
                  className="text-xl font-semibold text-gray-900"
                >
                  {t('assignmentsTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  {t('assignmentsDescription')}
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="w-full sm:w-72">
                  <span className="mb-1.5 block text-sm font-medium text-gray-700">
                    {t('searchLabel')}
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowCreateForm((value) => !value)}
                  className="whitespace-nowrap rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  {showCreateForm ? t('cancel') : t('createUser')}
                </button>
              </div>
            </div>

            {showCreateForm && (
              <form
                onSubmit={handleCreateUser}
                className="grid gap-4 border-b border-gray-200 bg-amber-50/50 p-5 sm:grid-cols-2 xl:grid-cols-3"
              >
                <label className="text-sm font-medium text-gray-700">
                  {t('form.email')}
                  <input
                    required
                    type="email"
                    maxLength={320}
                    autoComplete="email"
                    value={createForm.email}
                    onChange={(event) =>
                      setCreateForm({
                        ...createForm,
                        email: event.target.value,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 font-normal text-gray-900"
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  {t('form.username')}
                  <input
                    required
                    minLength={3}
                    maxLength={64}
                    autoComplete="username"
                    value={createForm.username}
                    onChange={(event) =>
                      setCreateForm({
                        ...createForm,
                        username: event.target.value,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 font-normal text-gray-900"
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  {t('form.displayName')}
                  <input
                    maxLength={120}
                    value={createForm.displayName}
                    onChange={(event) =>
                      setCreateForm({
                        ...createForm,
                        displayName: event.target.value,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 font-normal text-gray-900"
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  {t('form.password')}
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={createForm.password}
                    onChange={(event) =>
                      setCreateForm({
                        ...createForm,
                        password: event.target.value,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 font-normal text-gray-900"
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  {t('role')}
                  <CustomSelect
                    value={createForm.role}
                    ariaLabel={t('role')}
                    options={STAFF_ROLES.map((role) => ({
                      value: role,
                      label: t(`roles.${role}`),
                    }))}
                    onChange={(role) => {
                      if (role === 'MANAGER' || role === 'WAREHOUSE') {
                        setCreateForm((current) => ({
                          ...current,
                          role,
                        }));
                      }
                    }}
                    disabled={isSaving}
                    className="mt-1.5"
                    buttonClassName="font-normal"
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="w-full rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-60"
                  >
                    {isSaving ? t('saving') : t('form.submit')}
                  </button>
                </div>
              </form>
            )}

            {isLoading ? (
              <p className="p-6 text-gray-600" role="status">
                {t('loading')}
              </p>
            ) : users.length === 0 ? (
              <p className="p-6 text-gray-500" role="status">
                {debouncedSearch ? t('noSearchResults') : t('empty')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead className="bg-gray-50">
                    <tr className="border-b border-gray-200 text-left">
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('user')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('type')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('created')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('role')}
                      </th>

                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => {
                      return (
                        <tr
                          key={user.id}
                          className="border-b border-gray-100 last:border-b-0"
                        >
                          <td className="px-4 py-4">
                            <p className="font-medium text-gray-900">
                              <SearchHighlight
                                text={user.displayName || user.username}
                                query={debouncedSearch}
                              />
                            </p>
                            <p className="mt-1 text-sm text-gray-600">
                              <SearchHighlight
                                text={user.email}
                                query={debouncedSearch}
                              />
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              <SearchHighlight
                                text={`@${user.username}`}
                                query={debouncedSearch}
                              />
                            </p>
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-600">
                            {t(`userTypes.${user.userType}`)}
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-600">
                            {formatDate(user.createdAt, locale)}
                          </td>
                          <td className="px-4 py-4">
                            <CustomSelect
                              value={user.role}
                              ariaLabel={t('roleForUser', {
                                name: user.displayName || user.username,
                              })}
                              options={STAFF_ROLES.map((role) => ({
                                value: role,
                                label: t(`roles.${role}`),
                              }))}
                              disabled={isSaving}
                              onChange={(newRole) => {
                                if (
                                  (newRole === 'MANAGER' ||
                                    newRole === 'WAREHOUSE') &&
                                  newRole !== user.role
                                ) {
                                  setError('');
                                  setSuccess('');

                                  setPendingChange({
                                    user,
                                    newRole,
                                  });
                                }
                              }}
                              className="min-w-36"
                              buttonClassName="px-3 py-2"
                            />
                          </td>

                          <td className="px-4 py-4">
                            {user.canRevokeStaffAccess && (
                              <button
                                type="button"
                                disabled={isSaving}
                                aria-label={t('revokeForUser', {
                                  name: user.displayName || user.username,
                                })}
                                onClick={() => {
                                  setError('');
                                  setSuccess('');
                                  setPendingRevoke(user);
                                }}
                                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                              >
                                {t('revokeStaffAccess')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-col gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-gray-600">
                {t('userCount', { count: userTotal })}
              </p>
              <PaginationControls
                page={userPage}
                totalPages={userTotalPages}
                onPageChange={setUserPage}
                previousLabel={t('pagination.previous')}
                nextLabel={t('pagination.next')}
                pageLabel={t('pagination.label')}
              />
            </div>
          </section>
        )}

        {activeTab === 'history' && (
          <section
            className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"
            aria-labelledby="role-audit-title"
          >
            <div className="border-b border-gray-200 p-5">
              <h2
                id="role-audit-title"
                className="text-xl font-semibold text-gray-900"
              >
                {t('auditTitle')}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                {t('auditDescription')}
              </p>
            </div>
            {auditError ? (
              <p className="p-5 text-sm text-red-700" role="alert">
                {auditError}
              </p>
            ) : isAuditLoading ? (
              <p className="p-5 text-gray-600" role="status">
                {t('auditLoading')}
              </p>
            ) : auditEntries.length === 0 ? (
              <p className="p-5 text-gray-500" role="status">
                {t('auditEmpty')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px]">
                  <thead className="bg-gray-50">
                    <tr className="border-b border-gray-200 text-left">
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('auditDate')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('auditActor')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('auditTarget')}
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {t('auditChange')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="border-b border-gray-100 last:border-b-0"
                      >
                        <td className="whitespace-nowrap px-4 py-4 text-sm text-gray-600">
                          {formatAuditDate(entry.createdAt)}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-900">
                          {entry.actor.displayName || entry.actor.username}
                          <span className="mb-0 block text-xs text-gray-500">
                            {entry.actor.email}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-900">
                          {entry.targetUser.displayName ||
                            entry.targetUser.username}
                          <span className="mt-0.5 block text-xs text-gray-500">
                            {entry.targetUser.email}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-sm text-gray-700">
                          {entry.action === 'USER_CREATED' ? (
                            <>
                              {t('auditUserCreated')}{' '}
                              <span className="font-medium">
                                {t(`roles.${entry.newRole}`)}
                              </span>
                            </>
                          ) : (
                            <>
                              <span>
                                {t(`roles.${entry.previousRole ?? 'USER'}`)}
                              </span>
                              <span
                                className="mx-2 text-gray-400"
                                aria-hidden="true"
                              >
                                →
                              </span>
                              <span className="font-medium">
                                {t(`roles.${entry.newRole}`)}
                              </span>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationControls
              page={auditPage}
              totalPages={auditTotalPages}
              onPageChange={setAuditPage}
              previousLabel={t('pagination.previous')}
              nextLabel={t('pagination.next')}
              pageLabel={t('pagination.label')}
            />
          </section>
        )}
      </div>

      {pendingChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/50 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="role-confirm-title"
            aria-describedby="role-confirm-description"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2
              id="role-confirm-title"
              className="text-xl font-semibold text-gray-900"
            >
              {t('confirmTitle')}
            </h2>
            <p
              id="role-confirm-description"
              className="mt-3 text-sm leading-6 text-gray-600"
            >
              {t('confirmDescription', {
                name:
                  pendingChange.user.displayName || pendingChange.user.username,
                email: pendingChange.user.email,
                previousRole: t(`roles.${pendingChange.user.role}`),
                newRole: t(`roles.${pendingChange.newRole}`),
              })}
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPendingChange(null)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleRoleChange()}
                className="rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-wait disabled:opacity-60"
              >
                {isSaving ? t('saving') : t('confirmChange')}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingRevoke && (
        <Modal
          title={t('revokeTitle')}
          closeLabel={t('closeDialog')}
          onClose={() => {
            if (!isSaving) {
              setPendingRevoke(null);
            }
          }}
          footer={
            <>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPendingRevoke(null)}
                className={secondaryButtonClass}
              >
                {t('cancel')}
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleRevokeStaffAccess()}
                className={dangerButtonClass}
              >
                {isSaving ? t('saving') : t('revokeStaffAccess')}
              </button>
            </>
          }
        >
          <p className="text-sm leading-6 text-gray-700">
            {t('revokeDescription', {
              name: pendingRevoke.displayName || pendingRevoke.username,
              email: pendingRevoke.email,
              role: t(`roles.${pendingRevoke.role}`),
            })}
          </p>

          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {t('revokeWarning')}
          </p>
        </Modal>
      )}
    </div>
  );
}
