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
import { DateTimePicker } from '@/components/DateTimePicker';
import { primaryButtonClass } from '@/components/adminButtonStyles';
import {
  BANNER_TEXT_LIMITS,
  bannerTextsFrom,
  bannerTextsPayload,
  emptyBannerTexts,
  translatedLocales,
  type BannerPlacement,
  type BannerTextField,
} from '@/lib/adminBannerTexts';

const TRANSLATION_LOCALES = [
  { suffix: 'Ky', labelKey: 'translationKy' },
  { suffix: 'En', labelKey: 'translationEn' },
] as const;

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
  const [placement, setPlacement] = useState<BannerPlacement>('SLIDER');
  const [title, setTitle] = useState('');
  const [texts, setTexts] = useState(emptyBannerTexts);
  const setText = (field: BannerTextField, value: string) =>
    setTexts((current) => ({ ...current, [field]: value }));
  const isHero = placement === 'HERO';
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
    setTexts(emptyBannerTexts());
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
    setPlacement(banner.placement ?? 'SLIDER');
    setTitle(banner.title);
    setTexts(bannerTextsFrom(banner));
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
            ...(placement !== (editingBanner.placement ?? 'SLIDER')
              ? { placement }
              : {}),
            ...bannerTextsPayload(texts, placement, editingBanner),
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
            placement,
            ...bannerTextsPayload(texts, placement),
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
    timeStyle: 'short',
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

  const counts = {
    SLIDER: banners.filter((item) => (item.placement ?? 'SLIDER') === 'SLIDER')
      .length,
    HERO: banners.filter((item) => item.placement === 'HERO').length,
  };
  const visibleBanners = banners.filter(
    (item) => (item.placement ?? 'SLIDER') === placement,
  );

  const showPlacement = (next: BannerPlacement) => {
    if (next === placement) return;
    if (editingBannerId) resetForm();
    setError('');
    setSuccess('');
    setPlacement(next);
  };

  const shortLink = (value: string) => {
    if (value.startsWith('/')) return value;
    const url = URL.parse(value);
    return url
      ? `${url.hostname}${url.pathname.length > 1 ? '/…' : ''}`
      : value;
  };

  const fieldClass =
    'w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm';
  const labelClass = 'mb-1.5 block text-sm font-medium text-gray-700';

  return (
    <div className="space-y-6">
      {dialog}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-gray-600">{t('description')}</p>
      </div>

      <div
        role="tablist"
        aria-label={t('placement')}
        className="flex w-full gap-1 overflow-x-auto rounded-2xl border border-gray-200 bg-gray-50 p-1 sm:w-fit"
      >
        {(['SLIDER', 'HERO'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={placement === option}
            onClick={() => showPlacement(option)}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition sm:flex-none ${
              placement === option
                ? 'analytics-segment-active shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t(option === 'HERO' ? 'placementHero' : 'placementSlider')}
            <span className="rounded-full bg-gray-200 px-2 text-xs">
              {counts[option]}
            </span>
          </button>
        ))}
      </div>
      <p className="-mt-3 text-xs text-gray-500">
        {t(isHero ? 'placementHeroHelp' : 'placementSliderHelp')}
      </p>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6"
      >
        <h2 className="text-lg font-semibold text-gray-900">
          {editingBannerId ? t('editBanner') : t('createBanner')}
        </h2>
        <p className="mt-1 text-xs text-gray-500">{t('baseContentHelp')}</p>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="banner-title" className={labelClass}>
              {t('titleField')}
            </label>
            <input
              id="banner-title"
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={255}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="banner-link" className={labelClass}>
              {t('link')}
            </label>
            <input
              id="banner-link"
              name="link"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="/catalog"
              className={fieldClass}
            />
          </div>

          {isHero && (
            <>
              <div>
                <label htmlFor="banner-subtitle" className={labelClass}>
                  {t('subtitleField')}
                </label>
                <textarea
                  id="banner-subtitle"
                  name="subtitle"
                  value={texts.subtitle}
                  onChange={(event) => setText('subtitle', event.target.value)}
                  maxLength={BANNER_TEXT_LIMITS.subtitle}
                  rows={2}
                  className={fieldClass}
                />
              </div>

              <div>
                <label htmlFor="banner-button-text" className={labelClass}>
                  {t('buttonTextField')}
                </label>
                <input
                  id="banner-button-text"
                  name="buttonText"
                  value={texts.buttonText}
                  onChange={(event) =>
                    setText('buttonText', event.target.value)
                  }
                  maxLength={BANNER_TEXT_LIMITS.buttonText}
                  placeholder={t('buttonTextPlaceholder')}
                  className={fieldClass}
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="banner-alt" className={labelClass}>
              {t('altText')}
            </label>
            <input
              id="banner-alt"
              name="alt"
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="banner-image-file" className={labelClass}>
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
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-1.5"
            />
            <p className="mt-1.5 text-xs text-gray-500">{t('imageHelp')}</p>
          </div>

          {(imagePreviewUrl || (editingBannerId && image)) && (
            <div className="md:col-span-2">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-gray-200 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl ?? image}
                  alt={
                    alt ||
                    title ||
                    t(imagePreviewUrl ? 'bannerPreviewAlt' : 'currentBannerAlt')
                  }
                  className={`h-24 rounded-lg bg-gray-100 object-cover ${
                    isHero ? 'w-full sm:w-64' : 'w-40'
                  }`}
                />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-gray-800">
                    {imageFile ? t('imagePreview') : t('currentImage')}
                  </p>
                  {imageFile && (
                    <>
                      <p className="mt-1 truncate text-gray-600">
                        {imageFile.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t('fileSize', {
                          size: (imageFile.size / 1024 / 1024).toFixed(2),
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={clearSelectedImage}
                        className="mt-2 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        {t('removeSelectedImage')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <details className="group mt-5 rounded-xl border border-dashed border-gray-300">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-gray-900">
            <span>{t('translations')}</span>
            <span
              aria-hidden="true"
              className="text-gray-500 transition group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <div className="border-t border-gray-200 px-4 pb-4 pt-3">
            <p className="text-xs text-gray-500">{t('translationsHelp')}</p>
            <div className="mt-3 grid gap-5 md:grid-cols-2">
              {TRANSLATION_LOCALES.map(({ suffix, labelKey }) => {
                const fields: { field: BannerTextField; label: string }[] = [
                  { field: `title${suffix}`, label: t('titleField') },
                  ...(isHero
                    ? [
                        {
                          field: `subtitle${suffix}` as BannerTextField,
                          label: t('subtitleField'),
                        },
                        {
                          field: `buttonText${suffix}` as BannerTextField,
                          label: t('buttonTextField'),
                        },
                      ]
                    : []),
                  { field: `alt${suffix}`, label: t('altText') },
                ];
                return (
                  <div key={suffix} className="space-y-3">
                    <p className="text-sm font-medium text-gray-800">
                      {t(labelKey)}
                    </p>
                    {fields.map(({ field, label }) => (
                      <div key={field}>
                        <label
                          htmlFor={`banner-${field}`}
                          className="mb-1 block text-xs font-medium text-gray-600"
                        >
                          {t('translatedField', {
                            field: label,
                            language: t(labelKey),
                          })}
                        </label>
                        <input
                          id={`banner-${field}`}
                          name={field}
                          value={texts[field]}
                          onChange={(event) =>
                            setText(field, event.target.value)
                          }
                          maxLength={BANNER_TEXT_LIMITS[field]}
                          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </details>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="banner-starts-at" className={labelClass}>
              {t('startDate')}
            </label>
            <DateTimePicker
              id="banner-starts-at"
              name="startsAt"
              value={startsAt}
              describedBy={`banner-start-date-help banner-schedule-time-zone${startDateError ? ' banner-schedule-error' : ''}`}
              invalid={startDateError}
              onChange={(value) => {
                setStartsAt(withSeconds(value));
                setScheduleError(null);
              }}
            />
            <p
              id="banner-start-date-help"
              className="mt-1 text-xs text-gray-500"
            >
              {t('startDateHelp')}
            </p>
          </div>

          <div>
            <label htmlFor="banner-ends-at" className={labelClass}>
              {t('endDate')}
            </label>
            <DateTimePicker
              id="banner-ends-at"
              name="endsAt"
              value={endsAt}
              describedBy={`banner-end-date-help banner-schedule-time-zone${endDateError ? ' banner-schedule-error' : ''}`}
              invalid={endDateError}
              onChange={(value) => {
                setEndsAt(withSeconds(value));
                setScheduleError(null);
              }}
            />
            <p id="banner-end-date-help" className="mt-1 text-xs text-gray-500">
              {t('endDateHelp')}
            </p>
          </div>

          <p
            id="banner-schedule-time-zone"
            className="-mt-2 text-xs text-gray-500 [overflow-wrap:anywhere] md:col-span-2"
          >
            {browserTimeZone}
          </p>

          <div>
            <label htmlFor="banner-sort-order" className={labelClass}>
              {t('sortOrder')}
            </label>
            <input
              id="banner-sort-order"
              name="sortOrder"
              type="number"
              min={0}
              value={sortOrder}
              onChange={(event) => setSortOrder(Number(event.target.value))}
              className={fieldClass}
            />
          </div>

          <div className="flex items-end">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                id="banner-active"
                name="isActive"
                type="checkbox"
                role="switch"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative h-6 w-11 rounded-full bg-gray-300 transition peer-checked:bg-green-600 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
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

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            disabled={isSubmitting}
            className={primaryButtonClass}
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
              className="min-h-11 rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700"
            >
              {t('cancel')}
            </button>
          )}
        </div>
      </form>

      <section aria-label={t('listLabel')} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">
            {t(isHero ? 'listHero' : 'listSlider')}
          </h2>
          <p className="text-xs text-gray-500">{browserTimeZone}</p>
        </div>

        {visibleBanners.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
            {t(isHero ? 'emptyHero' : 'empty')}
          </div>
        ) : (
          <ul className="space-y-3">
            {visibleBanners.map((banner) => {
              const locales = translatedLocales(banner);
              return (
                <li key={banner.id}>
                  <article
                    aria-label={banner.title}
                    className={`grid gap-4 rounded-2xl border bg-white p-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center ${
                      editingBannerId === banner.id
                        ? 'border-amber-200'
                        : 'border-gray-200'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={banner.image}
                      alt={banner.alt || banner.title}
                      loading="lazy"
                      className="h-32 w-full rounded-xl bg-gray-100 object-cover sm:h-20 sm:w-32"
                    />

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                          {t('orderShort', { order: banner.sortOrder })}
                        </span>
                        {(['ky', 'en'] as const)
                          .filter((code) => locales[code])
                          .map((code) => (
                            <span
                              key={code}
                              title={t('hasTranslation')}
                              className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium uppercase text-blue-700"
                            >
                              {code}
                            </span>
                          ))}
                      </div>
                      <h3 className="truncate font-semibold text-gray-900">
                        {banner.title}
                      </h3>
                      {banner.alt && (
                        <p className="truncate text-xs text-gray-500">
                          {banner.alt}
                        </p>
                      )}
                      <p className="text-xs text-gray-600">
                        <span>
                          {banner.startsAt
                            ? formatScheduleDate(
                                banner.startsAt,
                                'scheduleStart',
                              )
                            : t('noStartDate')}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {banner.endsAt
                            ? formatScheduleDate(banner.endsAt, 'scheduleEnd')
                            : t('noEndDate')}
                        </span>
                      </p>
                      {banner.link && (
                        <p
                          className="truncate text-xs text-gray-500"
                          title={banner.link}
                        >
                          {t('linkShort', { link: shortLink(banner.link) })}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-gray-100 pt-3 sm:justify-end sm:border-0 sm:pt-0">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          role="switch"
                          checked={banner.isActive}
                          disabled={updatingBannerId === banner.id}
                          onChange={() => void handleToggleActive(banner)}
                          aria-label={t('activeFor', { title: banner.title })}
                          className="peer sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className="relative h-6 w-11 rounded-full bg-gray-300 transition peer-checked:bg-green-600 peer-disabled:opacity-50 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
                        />
                        <span
                          className={`w-20 text-xs font-medium ${
                            banner.isActive ? 'text-green-700' : 'text-gray-500'
                          }`}
                        >
                          {banner.isActive ? t('active') : t('inactive')}
                        </span>
                      </label>
                      <div className="flex items-center gap-1">
                        <AdminIconButton
                          action="edit"
                          label={t('edit')}
                          onClick={() => handleEdit(banner)}
                        />
                        <AdminIconButton
                          action="delete"
                          label={t('delete')}
                          onClick={() => handleDelete(banner)}
                        />
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
