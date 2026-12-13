'use client';

import { useEffect, useState, type SubmitEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  createAdminAboutHighlight,
  deleteAdminAboutHighlight,
  getAdminAbout,
  updateAdminAbout,
  updateAdminAboutHighlight,
} from '@/lib/adminAboutApi';
import {
  ABOUT_LOCALES,
  type AboutLocale,
  type AdminAboutPage,
  type LocalizedText,
} from '@/types/about';

const createEmptyLocalizedText = (): LocalizedText => ({
  ru: '',
  ky: '',
  en: '',
});

const inputClassName =
  'mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-gray-500 focus:ring-2 focus:ring-gray-200';

export default function AdminAboutPage() {
  const t = useTranslations('AdminAbout');

  const [about, setAbout] = useState<AdminAboutPage | null>(null);
  const [title, setTitle] = useState<LocalizedText>(createEmptyLocalizedText());
  const [description, setDescription] = useState<LocalizedText>(
    createEmptyLocalizedText(),
  );

  const [newHighlightTitle, setNewHighlightTitle] = useState<LocalizedText>(
    createEmptyLocalizedText(),
  );
  const [newHighlightDescription, setNewHighlightDescription] =
    useState<LocalizedText>(createEmptyLocalizedText());

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingPage, setIsSavingPage] = useState(false);
  const [isCreatingHighlight, setIsCreatingHighlight] = useState(false);
  const [savingHighlightId, setSavingHighlightId] = useState<string | null>(
    null,
  );
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(
    null,
  );

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const localeLabels: Record<AboutLocale, string> = {
    ru: t('locales.ru'),
    ky: t('locales.ky'),
    en: t('locales.en'),
  };

  const applyAboutData = (data: AdminAboutPage) => {
    setAbout(data);
    setTitle(data.title);
    setDescription(data.description);
  };

  useEffect(() => {
    let isCancelled = false;

    const loadAbout = async () => {
      try {
        const data = await getAdminAbout();

        if (!isCancelled) {
          applyAboutData(data);
        }
      } catch (requestError) {
        console.error('Failed to load About page:', requestError);

        if (!isCancelled) {
          setError(t('loadError'));
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadAbout();

    return () => {
      isCancelled = true;
    };
  }, [t]);

  const refreshAbout = async () => {
    const data = await getAdminAbout();
    setAbout(data);
    return data;
  };

  const handlePageSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setIsSavingPage(true);
      setError('');
      setSuccess('');

      await updateAdminAbout({
        title,
        description,
      });

      const updatedPage = await refreshAbout();
      setTitle(updatedPage.title);
      setDescription(updatedPage.description);

      setSuccess(t('pageSaveSuccess'));
    } catch (requestError) {
      console.error('Failed to update About page:', requestError);
      setError(t('saveError'));
    } finally {
      setIsSavingPage(false);
    }
  };

  const handleCreateHighlight = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setIsCreatingHighlight(true);
      setError('');
      setSuccess('');

      await createAdminAboutHighlight({
        title: newHighlightTitle,
        description: newHighlightDescription,
      });

      await refreshAbout();

      setNewHighlightTitle(createEmptyLocalizedText());
      setNewHighlightDescription(createEmptyLocalizedText());

      setSuccess(t('highlightCreateSuccess'));
    } catch (requestError) {
      console.error('Failed to create About highlight:', requestError);
      setError(t('saveError'));
    } finally {
      setIsCreatingHighlight(false);
    }
  };

  const updateHighlightTitle = (
    highlightId: string,
    locale: AboutLocale,
    value: string,
  ) => {
    setAbout((current) => {
      if (!current) return current;

      return {
        ...current,
        highlights: current.highlights.map((highlight) =>
          highlight.id === highlightId
            ? {
                ...highlight,
                title: {
                  ...highlight.title,
                  [locale]: value,
                },
              }
            : highlight,
        ),
      };
    });
  };

  const updateHighlightDescription = (
    highlightId: string,
    locale: AboutLocale,
    value: string,
  ) => {
    setAbout((current) => {
      if (!current) return current;

      return {
        ...current,
        highlights: current.highlights.map((highlight) =>
          highlight.id === highlightId
            ? {
                ...highlight,
                description: {
                  ...highlight.description,
                  [locale]: value,
                },
              }
            : highlight,
        ),
      };
    });
  };

  const handleUpdateHighlight = async (
    event: SubmitEvent<HTMLFormElement>,
    highlightId: string,
  ) => {
    event.preventDefault();

    const highlight = about?.highlights.find((item) => item.id === highlightId);

    if (!highlight) return;

    try {
      setSavingHighlightId(highlightId);
      setError('');
      setSuccess('');

      await updateAdminAboutHighlight(highlightId, {
        title: highlight.title,
        description: highlight.description,
      });

      await refreshAbout();

      setSuccess(t('highlightUpdateSuccess'));
    } catch (requestError) {
      console.error('Failed to update About highlight:', requestError);
      setError(t('saveError'));
    } finally {
      setSavingHighlightId(null);
    }
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    if (!window.confirm(t('confirmDelete'))) return;

    try {
      setDeletingHighlightId(highlightId);
      setError('');
      setSuccess('');

      await deleteAdminAboutHighlight(highlightId);

      setAbout((current) => {
        if (!current) return current;

        return {
          ...current,
          highlights: current.highlights.filter(
            (highlight) => highlight.id !== highlightId,
          ),
        };
      });

      setSuccess(t('highlightDeleteSuccess'));
    } catch (requestError) {
      console.error('Failed to delete About highlight:', requestError);
      setError(t('deleteError'));
    } finally {
      setDeletingHighlightId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  if (!about) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-red-600">{error || t('loadError')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">
          {t('description')}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700"
        >
          {success}
        </p>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('pageContent')}
        </h2>

        <form onSubmit={handlePageSubmit} className="mt-5 space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            {ABOUT_LOCALES.map((locale) => (
              <fieldset
                key={locale}
                className="min-w-0 space-y-4 rounded-xl border border-gray-200 p-4"
              >
                <legend className="px-2 text-sm font-semibold text-gray-800">
                  {localeLabels[locale]}
                </legend>

                <div>
                  <label
                    htmlFor={`about-title-${locale}`}
                    className="text-sm font-medium text-gray-700"
                  >
                    {t('pageTitle')}
                  </label>

                  <input
                    id={`about-title-${locale}`}
                    type="text"
                    required
                    maxLength={3000}
                    value={title[locale]}
                    onChange={(event) =>
                      setTitle((current) => ({
                        ...current,
                        [locale]: event.target.value,
                      }))
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`about-description-${locale}`}
                    className="text-sm font-medium text-gray-700"
                  >
                    {t('pageDescription')}
                  </label>

                  <textarea
                    id={`about-description-${locale}`}
                    required
                    maxLength={3000}
                    rows={5}
                    value={description[locale]}
                    onChange={(event) =>
                      setDescription((current) => ({
                        ...current,
                        [locale]: event.target.value,
                      }))
                    }
                    className={inputClassName}
                  />
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="submit"
            disabled={isSavingPage}
            className="rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSavingPage ? t('saving') : t('savePage')}
          </button>
        </form>
      </section>

      <section className="space-y-5">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('highlights')}
        </h2>

        {about.highlights.length === 0 && (
          <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
            {t('emptyHighlights')}
          </p>
        )}

        {about.highlights.map((highlight) => (
          <form
            key={highlight.id}
            onSubmit={(event) =>
              void handleUpdateHighlight(event, highlight.id)
            }
            className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-gray-900">
                {t('highlightTitle')}
              </h3>

              <button
                type="button"
                disabled={
                  savingHighlightId === highlight.id ||
                  deletingHighlightId === highlight.id
                }
                onClick={() => void handleDeleteHighlight(highlight.id)}
                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deletingHighlightId === highlight.id
                  ? t('saving')
                  : t('deleteHighlight')}
              </button>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              {ABOUT_LOCALES.map((locale) => (
                <fieldset
                  key={locale}
                  className="min-w-0 space-y-4 rounded-xl border border-gray-200 p-4"
                >
                  <legend className="px-2 text-sm font-semibold text-gray-800">
                    {localeLabels[locale]}
                  </legend>

                  <div>
                    <label
                      htmlFor={`highlight-${highlight.id}-title-${locale}`}
                      className="text-sm font-medium text-gray-700"
                    >
                      {t('highlightTitle')}
                    </label>

                    <input
                      id={`highlight-${highlight.id}-title-${locale}`}
                      type="text"
                      required
                      maxLength={3000}
                      value={highlight.title[locale]}
                      onChange={(event) =>
                        updateHighlightTitle(
                          highlight.id,
                          locale,
                          event.target.value,
                        )
                      }
                      className={inputClassName}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`highlight-${highlight.id}-description-${locale}`}
                      className="text-sm font-medium text-gray-700"
                    >
                      {t('highlightDescription')}
                    </label>

                    <textarea
                      id={`highlight-${highlight.id}-description-${locale}`}
                      required
                      maxLength={3000}
                      rows={4}
                      value={highlight.description[locale]}
                      onChange={(event) =>
                        updateHighlightDescription(
                          highlight.id,
                          locale,
                          event.target.value,
                        )
                      }
                      className={inputClassName}
                    />
                  </div>
                </fieldset>
              ))}
            </div>

            <button
              type="submit"
              disabled={
                savingHighlightId === highlight.id ||
                deletingHighlightId === highlight.id
              }
              className="mt-5 rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingHighlightId === highlight.id
                ? t('saving')
                : t('updateHighlight')}
            </button>
          </form>
        ))}
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('addHighlight')}
        </h2>

        <form onSubmit={handleCreateHighlight} className="mt-5 space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            {ABOUT_LOCALES.map((locale) => (
              <fieldset
                key={locale}
                className="min-w-0 space-y-4 rounded-xl border border-gray-200 p-4"
              >
                <legend className="px-2 text-sm font-semibold text-gray-800">
                  {localeLabels[locale]}
                </legend>

                <div>
                  <label
                    htmlFor={`new-highlight-title-${locale}`}
                    className="text-sm font-medium text-gray-700"
                  >
                    {t('highlightTitle')}
                  </label>

                  <input
                    id={`new-highlight-title-${locale}`}
                    type="text"
                    required
                    maxLength={3000}
                    value={newHighlightTitle[locale]}
                    onChange={(event) =>
                      setNewHighlightTitle((current) => ({
                        ...current,
                        [locale]: event.target.value,
                      }))
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`new-highlight-description-${locale}`}
                    className="text-sm font-medium text-gray-700"
                  >
                    {t('highlightDescription')}
                  </label>

                  <textarea
                    id={`new-highlight-description-${locale}`}
                    required
                    maxLength={3000}
                    rows={4}
                    value={newHighlightDescription[locale]}
                    onChange={(event) =>
                      setNewHighlightDescription((current) => ({
                        ...current,
                        [locale]: event.target.value,
                      }))
                    }
                    className={inputClassName}
                  />
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="submit"
            disabled={isCreatingHighlight}
            className="rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCreatingHighlight ? t('creating') : t('createHighlight')}
          </button>
        </form>
      </section>
    </div>
  );
}
