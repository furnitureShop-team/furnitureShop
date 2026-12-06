'use client';

import axios from 'axios';
import { AdminIconButton } from '@/components/AdminIconAction';
import { type SubmitEvent, useEffect, useState } from 'react';
import {
  type AdminCategory,
  type CategorySegment,
  createAdminCategory,
  deleteAdminCategory,
  getAdminCategories,
  updateAdminCategory,
} from '@/lib/adminCategoriesApi';
import { useTranslations } from 'next-intl';
import { getAdminCategoryParentOptions } from '@/lib/adminCategoryParents';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';
import { getAdminCategoryMutationErrorMessage } from '@/lib/adminCategoryMutationError';

interface CategoryRowProps {
  category: AdminCategory;
  level?: number;
  onEdit: (category: AdminCategory) => void;
  onDelete: (category: AdminCategory) => void;
}

function CategoryRow({
  category,
  level = 0,
  onEdit,
  onDelete,
}: CategoryRowProps) {
  const t = useTranslations('AdminCategories');
  return (
    <>
      <tr className="border-b border-gray-100">
        <td className="px-4 py-4">
          <div
            className="font-medium text-gray-900"
            style={{
              paddingLeft: `${level * 24}px`,
            }}
          >
            {level > 0 && <span className="mr-2 text-gray-400">↳</span>}

            {category.name}
          </div>
        </td>

        <td className="px-4 py-4 text-sm text-gray-600">{category.slug}</td>

        <td className="px-4 py-4 text-sm text-gray-600">
          {category.segment ? t(`segments.${category.segment}`) : '—'}
        </td>

        <td className="px-4 py-4 text-sm text-gray-600">
          {category.parentId ?? '—'}
        </td>

        <td className="px-4 py-4">
          <div className="flex items-center gap-2">
            <AdminIconButton
              action="edit"
              label={t('edit')}
              onClick={() => onEdit(category)}
            />
            <AdminIconButton
              action="delete"
              label={t('delete')}
              onClick={() => onDelete(category)}
            />
          </div>
        </td>
      </tr>

      {category.children?.map((child) => (
        <CategoryRow
          key={child.id}
          category={child}
          level={level + 1}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </>
  );
}

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [name, setName] = useState('');
  const [nameKy, setNameKy] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [segment, setSegment] = useState<CategorySegment>('COMMON');
  const [parentId, setParentId] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );

  const accessT = useTranslations('CatalogAccess');
  const t = useTranslations('AdminCategories');

  useEffect(() => {
    let isCancelled = false;

    getAdminCategories()
      .then((data) => {
        if (!isCancelled) {
          setCategories(data);
        }
      })
      .catch((error) => {
        console.error('Failed to load categories:', error);

        if (!isCancelled) {
          setError(t('loadError'));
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
  }, [t]);

  const handleEdit = (category: AdminCategory) => {
    setEditingCategoryId(category.id);
    setName(category.name);
    setNameKy(category.nameKy ?? '');
    setNameEn(category.nameEn ?? '');
    setSlug(category.slug);
    setSegment(category.segment ?? 'COMMON');
    setParentId(category.parentId ?? '');
    setError('');
    setSuccess('');

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  const handleDelete = async (category: AdminCategory) => {
    const confirmed = window.confirm(
      t('deleteConfirm', { name: category.name }),
    );

    if (!confirmed) {
      return;
    }

    try {
      setError('');
      setSuccess('');

      await deleteAdminCategory(category.id);

      const updatedCategories = await getAdminCategories();

      setCategories(updatedCategories);

      setSuccess(t('deleteSuccess'));
    } catch (requestError) {
      console.error('Failed to delete category:', requestError);

      setSuccess('');
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('deleteError')),
      );
    }
  };

  const handleCancelEdit = () => {
    setEditingCategoryId(null);
    setName('');
    setNameKy('');
    setNameEn('');
    setSlug('');
    setSegment('COMMON');
    setParentId('');
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setIsSubmitting(true);
      setError('');
      setSuccess('');

      const payload = {
        name,
        nameKy: nameKy || null,
        nameEn: nameEn || null,
        slug,
        segment,
        parentId: parentId || null,
      };

      if (editingCategoryId) {
        await updateAdminCategory(editingCategoryId, payload);
      } else {
        await createAdminCategory(payload);
      }

      setSuccess(editingCategoryId ? t('updateSuccess') : t('createSuccess'));

      setEditingCategoryId(null);
      setName('');
      setNameKy('');
      setNameEn('');
      setSlug('');
      setSegment('COMMON');
      setParentId('');

      const updatedCategories = await getAdminCategories();

      setCategories(updatedCategories);
    } catch (requestError) {
      if (
        !axios.isAxiosError(requestError) ||
        !requestError.response ||
        requestError.response.status >= 500
      ) {
        console.error('Failed to save category:', requestError);
      }

      setSuccess('');
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          getAdminCategoryMutationErrorMessage(
            requestError,
            t(editingCategoryId ? 'updateError' : 'createError'),
            (slug) => t('slugConflict', { slug }),
            (key) => t(key),
          ),
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const rootCategories = categories.filter(
    (category) => category.parentId === null,
  );
  const parentOptions = getAdminCategoryParentOptions(
    categories,
    editingCategoryId,
  );

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>

        <p className="mt-2 text-gray-600">{t('description')}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-6"
      >
        <h2 className="text-xl font-semibold text-gray-900">
          {editingCategoryId ? t('editCategory') : t('createCategory')}
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="category-name"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('name')}
            </label>

            <input
              id="category-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="category-name-ky"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('nameKy')}
            </label>
            <input
              id="category-name-ky"
              value={nameKy}
              onChange={(event) => setNameKy(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="category-name-en"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('nameEn')}
            </label>
            <input
              id="category-name-en"
              value={nameEn}
              onChange={(event) => setNameEn(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="category-slug"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('slug')}
            </label>

            <input
              id="category-slug"
              name="slug"
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              required
              placeholder="office-chairs"
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="category-segment"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('segment')}
            </label>

            <select
              id="category-segment"
              name="segment"
              value={segment}
              onChange={(event) =>
                setSegment(event.target.value as CategorySegment)
              }
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            >
              <option value="COMMON">{t('segments.COMMON')}</option>
              <option value="HOME">{t('segments.HOME')}</option>
              <option value="OFFICE">{t('segments.OFFICE')}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="category-parent"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('parent')}
            </label>

            <select
              id="category-parent"
              name="parentId"
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            >
              <option value="">{t('noParent')}</option>

              {parentOptions.map(({ category, level }) => (
                <option key={category.id} value={category.id}>
                  {`${'— '.repeat(level)}${category.name}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}

        {success && <p className="mt-4 text-sm text-green-600">{success}</p>}

        <div className="mt-6 flex gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-xl bg-gray-950 px-5 py-3 font-medium text-white disabled:opacity-50"
          >
            {isSubmitting
              ? t('saving')
              : editingCategoryId
                ? t('saveChanges')
                : t('createCategory')}
          </button>

          {editingCategoryId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="rounded-xl border border-gray-300 px-5 py-3 font-medium text-gray-700"
            >
              {t('cancel')}
            </button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {rootCategories.length === 0 ? (
          <div className="p-8 text-center text-gray-500">{t('empty')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr className="border-b border-gray-200 text-left">
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('name')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('slug')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('segment')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('parentId')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('actions')}
                  </th>
                </tr>
              </thead>

              <tbody>
                {rootCategories.map((category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
