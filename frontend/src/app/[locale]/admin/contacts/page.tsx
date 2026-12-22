'use client';

import { useConfirmationDialog } from '@/components/useConfirmationDialog';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  createSocialLink,
  createStoreContact,
  deleteSocialLink,
  deleteStoreContact,
  getAdminContacts,
  updateSocialLink,
  updateStoreContact,
  type SocialPlatform,
  type StoreContact,
  type StoreContactType,
  type StoreSocialLink,
} from '@/lib/contactsApi';
import { CustomSelect } from '@/components/CustomSelect';
import { primaryButtonClass } from '@/components/adminButtonStyles';

const contactTypes: StoreContactType[] = [
  'PHONE',
  'EMAIL',
  'ADDRESS',
  'BUSINESS_HOURS',
];

const socialPlatforms: SocialPlatform[] = ['INSTAGRAM', 'WHATSAPP', 'TELEGRAM'];

export default function AdminContactsPage() {
  const t = useTranslations('AdminContacts');
  const { ask, dialog } = useConfirmationDialog();

  const [contacts, setContacts] = useState<StoreContact[]>([]);
  const [socialLinks, setSocialLinks] = useState<StoreSocialLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [contactType, setContactType] = useState<StoreContactType>('PHONE');
  const [contactValue, setContactValue] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [editingContactId, setEditingContactId] = useState<string | null>(null);

  const [platform, setPlatform] = useState<SocialPlatform>('INSTAGRAM');
  const [url, setUrl] = useState('');
  const [editingSocialLinkId, setEditingSocialLinkId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let isActive = true;

    getAdminContacts()
      .then((response) => {
        if (isActive) {
          setContacts(response.contacts);
          setSocialLinks(response.socialLinks);
        }
      })
      .catch((requestError: unknown) => {
        console.error('Failed to load store contacts:', requestError);

        if (isActive) {
          setError(t('loadError'));
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [t]);

  const resetContactForm = () => {
    setEditingContactId(null);
    setContactType('PHONE');
    setContactValue('');
    setSortOrder('0');
  };

  const resetSocialForm = () => {
    setEditingSocialLinkId(null);
    setPlatform('INSTAGRAM');
    setUrl('');
  };

  const handleContactSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const payload = {
      type: contactType,
      value: contactValue.trim(),
      sortOrder: Number(sortOrder),
    };

    try {
      setIsSaving(true);

      if (editingContactId) {
        const updated = await updateStoreContact(editingContactId, payload);

        setContacts((current) =>
          current.map((contact) =>
            contact.id === updated.id ? updated : contact,
          ),
        );
      } else {
        const created = await createStoreContact(payload);
        setContacts((current) => [...current, created]);
      }

      setSuccess(t('saveSuccess'));
      resetContactForm();
    } catch (requestError) {
      console.error('Failed to save store contact:', requestError);
      setError(t('saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSocialSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const normalizedUrl = url.trim();

    if (!/^https?:\/\//iu.test(normalizedUrl)) {
      setError(t('invalidUrl'));
      return;
    }

    try {
      const parsedUrl = new URL(normalizedUrl);

      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        setError(t('invalidUrl'));
        return;
      }
    } catch {
      setError(t('invalidUrl'));
      return;
    }

    try {
      setIsSaving(true);

      if (editingSocialLinkId) {
        const updated = await updateSocialLink(editingSocialLinkId, {
          platform,
          url: normalizedUrl,
        });

        setSocialLinks((current) =>
          current.map((link) => (link.id === updated.id ? updated : link)),
        );
      } else {
        const created = await createSocialLink({
          platform,
          url: normalizedUrl,
        });

        setSocialLinks((current) => [...current, created]);
      }

      setSuccess(t('saveSuccess'));
      resetSocialForm();
    } catch (requestError) {
      console.error('Failed to save social link:', requestError);
      setError(t('saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditContact = (contact: StoreContact) => {
    setEditingContactId(contact.id);
    setContactType(contact.type);
    setContactValue(contact.value);
    setSortOrder(String(contact.sortOrder));
    setError('');
    setSuccess('');
  };

  const handleEditSocialLink = (link: StoreSocialLink) => {
    setEditingSocialLinkId(link.id);
    setPlatform(link.platform);
    setUrl(link.url);
    setError('');
    setSuccess('');
  };

  const performDeleteContact = async (contact: StoreContact) => {
    try {
      setError('');
      setSuccess('');
      await deleteStoreContact(contact.id);
      setContacts((current) =>
        current.filter((item) => item.id !== contact.id),
      );

      if (editingContactId === contact.id) {
        resetContactForm();
      }

      setSuccess(t('deleteSuccess'));
    } catch (requestError) {
      console.error('Failed to delete store contact:', requestError);
      setError(t('deleteError'));
    }
  };

  const performDeleteSocialLink = async (link: StoreSocialLink) => {
    try {
      setError('');
      setSuccess('');
      await deleteSocialLink(link.id);
      setSocialLinks((current) =>
        current.filter((item) => item.id !== link.id),
      );

      if (editingSocialLinkId === link.id) {
        resetSocialForm();
      }

      setSuccess(t('deleteSuccess'));
    } catch (requestError) {
      console.error('Failed to delete social link:', requestError);
      setError(t('deleteError'));
    }
  };

  const handleDeleteContact = (contact: StoreContact) => {
    ask(`${t('deleteConfirm')}\n${contact.value}`, () =>
      performDeleteContact(contact),
    );
  };

  const handleDeleteSocialLink = (link: StoreSocialLink) => {
    ask(`${t('deleteConfirm')}\n${link.platform}: ${link.url}`, () =>
      performDeleteSocialLink(link),
    );
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  const orderedContacts = [...contacts].sort(
    (first, second) =>
      contactTypes.indexOf(first.type) - contactTypes.indexOf(second.type) ||
      first.sortOrder - second.sortOrder,
  );

  const orderedSocialLinks = [...socialLinks].sort(
    (first, second) =>
      socialPlatforms.indexOf(first.platform) -
      socialPlatforms.indexOf(second.platform),
  );

  return (
    <div className="space-y-8">
      {dialog}
      <header>
        <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>
        <p className="mt-2 text-gray-600">{t('description')}</p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="rounded-xl bg-green-50 p-4 text-green-700">
          {success}
        </p>
      )}

      <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-gray-900">
          {editingContactId ? t('editContact') : t('addContact')}
        </h2>

        <form
          onSubmit={handleContactSubmit}
          className="grid gap-4 md:grid-cols-3"
        >
          <div>
            <label
              htmlFor="contact-type"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('type')}
            </label>
            <CustomSelect
              id="contact-type"
              value={contactType}
              options={contactTypes.map((type) => ({
                value: type,
                label: t(`types.${type}`),
              }))}
              onChange={(value) => setContactType(value as StoreContactType)}
              buttonClassName="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="contact-value"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('value')}
            </label>
            <input
              id="contact-value"
              value={contactValue}
              onChange={(event) => setContactValue(event.target.value)}
              required
              maxLength={500}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="contact-sort-order"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('sortOrder')}
            </label>
            <input
              id="contact-sort-order"
              type="number"
              min="0"
              max="2147483647"
              step="1"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              required
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div className="flex flex-wrap gap-3 md:col-span-3">
            <button
              type="submit"
              disabled={isSaving}
              className={primaryButtonClass}
            >
              {isSaving ? t('saving') : t('save')}
            </button>

            {editingContactId && (
              <button
                type="button"
                onClick={resetContactForm}
                className="rounded-xl border border-gray-300 px-5 py-3 font-medium text-gray-700"
              >
                {t('cancel')}
              </button>
            )}
          </div>
        </form>

        <div className="space-y-3">
          {contacts.length === 0 ? (
            <p className="text-gray-500">{t('emptyContacts')}</p>
          ) : (
            orderedContacts.map((contact) => (
              <div
                key={contact.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-4"
              >
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">
                    {t(`types.${contact.type}`)}
                  </p>
                  <p className="break-words font-medium text-gray-900">
                    {contact.value}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditContact(contact)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  >
                    {t('edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteContact(contact)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700"
                  >
                    {t('delete')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-gray-900">
          {editingSocialLinkId ? t('editSocialLink') : t('addSocialLink')}
        </h2>

        <form
          onSubmit={handleSocialSubmit}
          className="grid gap-4 md:grid-cols-2"
        >
          <div>
            <label
              htmlFor="social-platform"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('platform')}
            </label>
            <CustomSelect
              id="social-platform"
              value={platform}
              options={socialPlatforms.map((item) => ({
                value: item,
                label: t(`platforms.${item}`),
                disabled: socialLinks.some(
                  (link) =>
                    link.platform === item && link.id !== editingSocialLinkId,
                ),
              }))}
              onChange={(value) => setPlatform(value as SocialPlatform)}
              buttonClassName="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="social-url"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('url')}
            </label>
            <input
              id="social-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://..."
              required
              maxLength={2048}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div className="flex flex-wrap gap-3 md:col-span-2">
            <button
              type="submit"
              disabled={isSaving}
              className={primaryButtonClass}
            >
              {isSaving ? t('saving') : t('save')}
            </button>

            {editingSocialLinkId && (
              <button
                type="button"
                onClick={resetSocialForm}
                className="rounded-xl border border-gray-300 px-5 py-3 font-medium text-gray-700"
              >
                {t('cancel')}
              </button>
            )}
          </div>
        </form>

        <div className="space-y-3">
          {socialLinks.length === 0 ? (
            <p className="text-gray-500">{t('emptySocialLinks')}</p>
          ) : (
            orderedSocialLinks.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-4"
              >
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">
                    {t(`platforms.${link.platform}`)}
                  </p>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-sm text-blue-700 hover:underline"
                  >
                    {link.url}
                  </a>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditSocialLink(link)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  >
                    {t('edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSocialLink(link)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700"
                  >
                    {t('delete')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
