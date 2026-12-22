'use client';

import { useConfirmationDialog } from '@/components/useConfirmationDialog';

import { AdminIconButton } from '@/components/AdminIconAction';

import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import {
  type AdminBanner,
  createAdminBanner,
  deleteAdminBanner,
  getAdminBanners,
  updateAdminBanner,
} from '@/lib/adminBannersApi';
import { useLocale, useTranslations } from 'next-intl';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';
import { getAdminBannerMutationErrorMessage } from '@/lib/adminBannerMutationError';

function toDateTimeLocal(value: string | Date | null): string {
  if (!value) return '';

  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';

  const year = String(date.getFullYear()).padStart(4, '0');
  const [month, day, hours, minutes, seconds] = [
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  ].map((part) => String(part).padStart(2, '0'));

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

type LocalDateError = 'dateLocalInvalid' | 'dateLocalAmbiguous';

function parseDateTimeLocal(
  value: string,
): { iso: string | null } | { error: LocalDateError } {
  if (!value) return { iso: null };

  const date = new Date(value);
  if (toDateTimeLocal(date) !== value) return { error: 'dateLocalInvalid' };

  const nextDay = new Date(date);
  nextDay.setDate(date.getDate() + 1);
  const clockShift = nextDay.getTime() - date.getTime() - 86_400_000;
  if (
    clockShift > 0 &&
    toDateTimeLocal(new Date(date.getTime() + clockShift)) === value
  ) {
    return { error: 'dateLocalAmbiguous' };
  }

  return { iso: date.toISOString() };
}

function withSeconds(value: string): string {
  return /T\d{2}:\d{2}$/.test(value) ? `${value}:00` : value;
}

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<AdminBanner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [scheduleError, setScheduleError] = useState<{
    field: 'startsAt' | 'endsAt';
    message: LocalDateError | 'dateRangeInvalid';
  } | null>(null);
  const [success, setSuccess] = useState('');
  const [title, setTitle] = useState('');
  const [image, setImage] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState('');
  const [link, setLink] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [editingBanner, setEditingBanner] = useState<AdminBanner | null>(null);
  const [updatingBannerId, setUpdatingBannerId] = useState<string | null>(null);
  const editingBannerId = editingBanner?.id ?? null;

  const accessT = useTranslations('CatalogAccess');
  const t = useTranslations('AdminBanners');
  const { ask, dialog } = useConfirmationDialog();
  const locale = useLocale();
  const getBannerMutationError = (error: unknown, fallback: string) =>
    getCatalogMutationErrorMessage(
      error,
      accessT,
      getAdminBannerMutationErrorMessage(error, fallback, (key) => t(key)),
    );

  useEffect(() => {
    let isCancelled = false;

    getAdminBanners()
      .then((data) => {
        if (!isCancelled) {
          setBanners(data);
        }
      })
      .catch((error) => {
        console.error('Failed to load banners:', error);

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

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const clearSelectedImage = () => {
    setImageFile(null);
    setImagePreviewUrl(null);

    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
  };

  const resetForm = () => {
    setEditingBanner(null);
    setTitle('');
    setImage('');
    clearSelectedImage();
    if (fileInputRef.current) fileInputRef.current.value = '';
    setAlt('');
    setLink('');

    setSortOrder(0);
    setIsActive(true);
    setStartsAt('');
    setEndsAt('');
    setScheduleError(null);
  };

  const handleEdit = (banner: AdminBanner) => {
    setEditingBanner(banner);
    setTitle(banner.title);
    setImage(banner.image);
    clearSelectedImage();
    if (fileInputRef.current) fileInputRef.current.value = '';
    setAlt(banner.alt ?? '');
    setLink(banner.link ?? '');
    setSortOrder(banner.sortOrder);
    setIsActive(banner.isActive);
    setStartsAt(toDateTimeLocal(banner.startsAt));
    setEndsAt(toDateTimeLocal(banner.endsAt));
    setScheduleError(null);
    setError('');
    setSuccess('');

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  const handleCancelEdit = () => {
    resetForm();
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setScheduleError(null);
    setError('');
    setSuccess('');

    if (!editingBannerId && !imageFile) {
      setError(t('imageRequired'));
      return;
    }

    const originalBanner = editingBannerId
      ? banners.find((banner) => banner.id === editingBannerId)
      : null;

    if (editingBannerId && !originalBanner) {
      setError(t('notFound'));
      return;
    }

    const startsAtChanged =
      !editingBanner || startsAt !== toDateTimeLocal(editingBanner.startsAt);

    const endsAtChanged =
      !editingBanner || endsAt !== toDateTimeLocal(editingBanner.endsAt);

    const start = startsAtChanged
      ? parseDateTimeLocal(startsAt)
      : { iso: originalBanner?.startsAt ?? null };
    if ('error' in start) {
      setScheduleError({ field: 'startsAt', message: start.error });
      return;
    }

    const end = endsAtChanged
      ? parseDateTimeLocal(endsAt)
      : { iso: originalBanner?.endsAt ?? null };
    if ('error' in end) {
      setScheduleError({ field: 'endsAt', message: end.error });
      return;
    }

    if (start.iso && end.iso && new Date(end.iso) <= new Date(start.iso)) {
      setScheduleError({ field: 'endsAt', message: 'dateRangeInvalid' });
      return;
    }

    try {
      setIsSubmitting(true);

      const payload = {
        title,
        isActive,
        sortOrder,

        ...(startsAtChanged ? { startsAt: start.iso } : {}),

        ...(endsAtChanged ? { endsAt: end.iso } : {}),
      };

      const wasEditing = editingBannerId !== null;
      const trimmedAlt = alt.trim();
      const trimmedLink = link.trim();

      if (editingBanner) {
        await updateAdminBanner(
          editingBanner.id,
          {
            ...payload,
            ...(alt !== (editingBanner.alt ?? '')
              ? { alt: trimmedAlt || null }
              : {}),
            ...(link !== (editingBanner.link ?? '')
              ? { link: trimmedLink || null }
              : {}),
          },
          imageFile,
        );
      } else {
        if (!imageFile) return;

        await createAdminBanner(
          {
            ...payload,
            ...(trimmedAlt ? { alt: trimmedAlt } : {}),
            ...(trimmedLink ? { link: trimmedLink } : {}),
          },
          imageFile,
        );
      }

      const updatedBanners = await getAdminBanners();

      setBanners(updatedBanners);

      setSuccess(wasEditing ? t('updateSuccess') : t('createSuccess'));

      resetForm();
    } catch (requestError) {
      console.error('Failed to save banner:', requestError);

      setSuccess('');
      setError(getBannerMutationError(requestError, t('saveError')));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  const dateFormatter = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'long',
  });
  const browserTimeZone = t('browserTimeZone', {
    timeZone: dateFormatter.resolvedOptions().timeZone,
  });
  const startDateError = scheduleError?.field === 'startsAt';
  const endDateError = scheduleError?.field === 'endsAt';

  const formatScheduleDate = (
    value: string,
    field: 'scheduleStart' | 'scheduleEnd',
  ) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t('scheduleDateUnavailable');

    return t(field, { date: dateFormatter.format(date) });
  };

  const handleToggleActive = async (banner: AdminBanner) => {
    try {
      setUpdatingBannerId(banner.id);
      setError('');
      setSuccess('');

      const updatedBanner = await updateAdminBanner(banner.id, {
        isActive: !banner.isActive,
      });

      setBanners((currentBanners) =>
        currentBanners.map((currentBanner) =>
          currentBanner.id === updatedBanner.id ? updatedBanner : currentBanner,
        ),
      );

      setSuccess(
        t(updatedBanner.isActive ? 'activatedSuccess' : 'deactivatedSuccess'),
      );
    } catch (requestError) {
      console.error('Failed to update banner status:', requestError);
      setSuccess('');

      setError(getBannerMutationError(requestError, t('statusUpdateError')));
    } finally {
      setUpdatingBannerId(null);
    }
  };

  const performDelete = async (banner: AdminBanner) => {
    try {
      setError('');
      setSuccess('');

      await deleteAdminBanner(banner.id);

      setBanners((currentBanners) =>
        currentBanners.filter(
          (currentBanner) => currentBanner.id !== banner.id,
        ),
      );

      if (editingBannerId === banner.id) {
        resetForm();
      }

      setSuccess(t('deleteSuccess'));
    } catch (requestError) {
      console.error('Failed to delete banner:', requestError);

      setSuccess('');
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('deleteError')),
      );
    }
  };

  const handleDelete = (banner: AdminBanner) => {
    ask(t('deleteConfirm', { title: banner.title }), () =>
      performDelete(banner),
    );
  };

  return (
    <div className="space-y-8">
      {dialog}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>

        <p className="mt-2 text-gray-600">{t('description')}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-6"
      >
        <h2 className="text-xl font-semibold text-gray-900">
          {editingBannerId ? t('editBanner') : t('createBanner')}
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="banner-title"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('titleField')}
            </label>

            <input
              id="banner-title"
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={255}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-image-file"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('imageLabel')}
            </label>

            <input
              ref={imageInputRef}
              id="banner-image-file"
              name="imageFile"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              required={!editingBannerId}
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;

                if (!file) {
                  clearSelectedImage();
                  return;
                }

                const allowedTypes = [
                  'image/jpeg',
                  'image/png',
                  'image/webp',
                  'image/avif',
                ];

                if (!allowedTypes.includes(file.type)) {
                  setError(t('invalidImageFormat'));
                  clearSelectedImage();
                  return;
                }

                if (file.size > 5 * 1024 * 1024) {
                  setError(t('imageTooLarge'));
                  clearSelectedImage();
                  return;
                }

                setError('');
                setImageFile(file);
                setImagePreviewUrl(URL.createObjectURL(file));
              }}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-gray-100 file:px-4 file:py-2"
            />

            <p className="mt-2 text-xs text-gray-500">{t('imageHelp')}</p>

            {imageFile && imagePreviewUrl && (
              <div className="mt-4 rounded-xl border border-gray-200 p-4">
                <p className="mb-3 text-sm font-semibold text-gray-800">
                  {t('imagePreview')}
                </p>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl}
                  alt={alt || title || t('bannerPreviewAlt')}
                  className="h-44 w-full rounded-lg bg-gray-100 object-contain"
                />

                <p className="mt-3 break-all text-sm font-medium text-gray-800">
                  {imageFile.name}
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  {t('fileSize', {
                    size: (imageFile.size / 1024 / 1024).toFixed(2),
                  })}
                </p>

                <button
                  type="button"
                  onClick={clearSelectedImage}
                  className="mt-3 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  {t('removeSelectedImage')}
                </button>
              </div>
            )}

            {editingBannerId && image && !imagePreviewUrl && (
              <div className="mt-4 rounded-xl border border-gray-200 p-4">
                <p className="mb-3 text-sm font-medium text-gray-700">
                  {t('currentImage')}
                </p>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image}
                  alt={alt || title || t('currentBannerAlt')}
                  className="h-44 w-full rounded-lg bg-gray-100 object-contain"
                />
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="banner-alt"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('altText')}
            </label>

            <input
              id="banner-alt"
              name="alt"
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-link"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('link')}
            </label>

            <input
              id="banner-link"
              name="link"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="/catalog"
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <p
            id="banner-schedule-time-zone"
            className="text-xs text-gray-600 [overflow-wrap:anywhere] md:col-span-2"
          >
            {browserTimeZone}
          </p>

          <div>
            <label
              htmlFor="banner-starts-at"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('startDate')}
            </label>

            <input
              id="banner-starts-at"
              name="startsAt"
              type="datetime-local"
              step={1}
              value={startsAt}
              aria-describedby={`banner-start-date-help banner-schedule-time-zone${startDateError ? ' banner-schedule-error' : ''}`}
              aria-invalid={startDateError || undefined}
              onChange={(event) => {
                setStartsAt(withSeconds(event.target.value));
                setScheduleError(null);
              }}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />

            <p
              id="banner-start-date-help"
              className="mt-1 text-xs text-gray-500"
            >
              {t('startDateHelp')}
            </p>
          </div>

          <div>
            <label
              htmlFor="banner-ends-at"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('endDate')}
            </label>

            <input
              id="banner-ends-at"
              name="endsAt"
              type="datetime-local"
              step={1}
              value={endsAt}
              aria-describedby={`banner-end-date-help banner-schedule-time-zone${endDateError ? ' banner-schedule-error' : ''}`}
              aria-invalid={endDateError || undefined}
              onChange={(event) => {
                setEndsAt(withSeconds(event.target.value));
                setScheduleError(null);
              }}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />

            <p id="banner-end-date-help" className="mt-1 text-xs text-gray-500">
              {t('endDateHelp')}
            </p>
          </div>

          <div>
            <label
              htmlFor="banner-sort-order"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('sortOrder')}
            </label>

            <input
              id="banner-sort-order"
              name="sortOrder"
              type="number"
              min={0}
              value={sortOrder}
              onChange={(event) => setSortOrder(Number(event.target.value))}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div className="flex items-end">
            <label className="flex items-center gap-3 pb-3">
              <input
                id="banner-active"
                name="isActive"
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="h-4 w-4"
              />

              <span className="text-sm font-medium text-gray-700">
                {t('active')}
              </span>
            </label>
          </div>
        </div>

        {scheduleError && (
          <p
            id="banner-schedule-error"
            role="alert"
            className="mt-4 text-sm text-red-600"
          >
            {t(scheduleError.message)}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}

        {success && (
          <p role="status" className="mt-4 text-sm text-green-600">
            {success}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-xl bg-gray-950 px-5 py-3 font-medium text-white disabled:opacity-50"
          >
            {isSubmitting
              ? t('saving')
              : editingBannerId
                ? t('saveChanges')
                : t('createBanner')}
          </button>

          {editingBannerId && (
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
        {banners.length === 0 ? (
          <div className="p-8 text-center text-gray-500">{t('empty')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr className="border-b border-gray-200 text-left">
                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('titleField')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('image')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('status')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold text-gray-500">
                    <span className="uppercase">{t('schedule')}</span>
                    <span className="mt-1 block font-normal">
                      {browserTimeZone}
                    </span>
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('order')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('link')}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t('actions')}
                  </th>
                </tr>
              </thead>

              <tbody>
                {banners.map((banner) => (
                  <tr
                    key={banner.id}
                    className="border-b border-gray-100 last:border-b-0"
                  >
                    <td className="px-4 py-4">
                      <p className="font-medium text-gray-900">
                        {banner.title}
                      </p>

                      {banner.alt && (
                        <p className="mt-1 text-xs text-gray-500">
                          {banner.alt}
                        </p>
                      )}
                    </td>

                    <td className="max-w-xs px-4 py-4 text-sm text-gray-600">
                      <span className="break-all">{banner.image}</span>
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={
                          banner.isActive
                            ? 'rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-700'
                            : 'rounded-full bg-gray-100 px-3 py-1 text-sm font-medium text-gray-600'
                        }
                      >
                        {banner.isActive ? t('active') : t('inactive')}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      <p>
                        {banner.startsAt
                          ? formatScheduleDate(banner.startsAt, 'scheduleStart')
                          : t('noStartDate')}
                      </p>
                      <p className="mt-1">
                        {banner.endsAt
                          ? formatScheduleDate(banner.endsAt, 'scheduleEnd')
                          : t('noEndDate')}
                      </p>
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {banner.sortOrder}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {banner.link || '—'}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <AdminIconButton
                          action="edit"
                          label={t('edit')}
                          onClick={() => handleEdit(banner)}
                        />

                        <button
                          type="button"
                          disabled={updatingBannerId === banner.id}
                          onClick={() => void handleToggleActive(banner)}
                          className="text-sm font-medium text-amber-600 hover:text-amber-800 disabled:opacity-50"
                        >
                          {updatingBannerId === banner.id
                            ? t('saving')
                            : banner.isActive
                              ? t('disable')
                              : t('enable')}
                        </button>

                        <AdminIconButton
                          action="delete"
                          label={t('delete')}
                          onClick={() => void handleDelete(banner)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
