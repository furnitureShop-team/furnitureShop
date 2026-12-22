'use client';

import { useConfirmationDialog } from '@/components/useConfirmationDialog';

import Image from 'next/image';
import { AdminIconButton } from '@/components/AdminIconAction';
import { ChangeEvent, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  deleteAdminProductImage,
  getAdminProduct,
  updateAdminProductImage,
  uploadAdminProductImage,
  type AdminProductImage,
} from '@/lib/adminProductsApi';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';

interface AdminProductImagesProps {
  productId: string;
  initialImages: AdminProductImage[];
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export default function AdminProductImages({
  productId,
  initialImages,
}: AdminProductImagesProps) {
  const t = useTranslations('AdminProductImages');
  const accessT = useTranslations('CatalogAccess');
  const { ask, dialog, successText } = useConfirmationDialog();

  const [images, setImages] = useState(
    [...initialImages].sort((a, b) => a.sortOrder - b.sortOrder),
  );

  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState('');
  const confirmationT = useTranslations('ConfirmationDialog');

  const refreshImages = async () => {
    const product = await getAdminProduct(productId);

    setImages(
      [...(product.images ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    );
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDeleteSuccess('');
    setError(null);

    const selectedFile = event.target.files?.[0] ?? null;

    if (!selectedFile) {
      setFile(null);
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setFile(null);
      setError(t('fileTooLarge'));
      event.target.value = '';
      return;
    }

    setFile(selectedFile);
  };

  const handleUpload = async () => {
    setDeleteSuccess('');
    if (!file) {
      return;
    }

    setIsUploading(true);
    setError(null);

    try {
      await uploadAdminProductImage(productId, file);

      await refreshImages();
      setFile(null);
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('uploadError')),
      );
    } finally {
      setIsUploading(false);
    }
  };

  const updateLocalImage = (
    imageId: string,
    changes: Partial<AdminProductImage>,
  ) => {
    setImages((current) =>
      current.map((image) =>
        image.id === imageId
          ? {
              ...image,
              ...changes,
            }
          : image,
      ),
    );
  };

  const handleSave = async (image: AdminProductImage) => {
    setDeleteSuccess('');
    setSavingId(image.id);
    setError(null);

    try {
      await updateAdminProductImage(productId, image.id, {
        alt: image.alt ?? '',
        sortOrder: image.sortOrder,
      });

      await refreshImages();
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('saveError')),
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleSetMain = async (imageId: string) => {
    setDeleteSuccess('');
    setSavingId(imageId);
    setError(null);

    try {
      await updateAdminProductImage(productId, imageId, {
        isMain: true,
      });

      await refreshImages();
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('saveError')),
      );
    } finally {
      setSavingId(null);
    }
  };

  const performDelete = async (image: AdminProductImage) => {
    setDeletingId(image.id);
    setError(null);
    setDeleteSuccess('');

    try {
      await deleteAdminProductImage(productId, image.id);
      // Reflect the successful mutation even if the subsequent read fails.
      setImages((current) => current.filter((item) => item.id !== image.id));
      setDeleteSuccess(successText);
      try {
        await refreshImages();
      } catch {
        setError(confirmationT('refreshError'));
      }
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('deleteError')),
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleDelete = (image: AdminProductImage) => {
    if (isUploading || savingId !== null || deletingId !== null) return;
    ask(`${t('deleteConfirm')}\n${image.alt || t('preview')}`, () =>
      performDelete(image),
    );
  };

  return (
    <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">
      {dialog}
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{t('title')}</h2>

        <p className="mt-1 text-sm text-gray-500">{t('description')}</p>
      </div>

      {deleteSuccess && (
        <p
          role="status"
          className="mt-5 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700"
        >
          {deleteSuccess}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 rounded-xl bg-gray-50 p-4 sm:flex-row sm:items-center">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={handleFileChange}
          className="block w-full text-sm text-gray-600"
        />

        <button
          type="button"
          disabled={!file || isUploading}
          onClick={() => void handleUpload()}
          className="shrink-0 rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isUploading ? t('uploading') : t('upload')}
        </button>
      </div>

      {images.length === 0 ? (
        <p className="mt-6 text-sm text-gray-500">{t('empty')}</p>
      ) : (
        <div className="mt-6 space-y-4">
          {images.map((image) => (
            <div
              key={image.id}
              className="grid gap-5 rounded-xl border border-gray-200 p-4 lg:grid-cols-[140px_1fr_auto]"
            >
              <div className="relative h-32 w-32 overflow-hidden rounded-xl bg-gray-100">
                <Image
                  src={image.url}
                  unoptimized
                  alt={image.alt || t('preview')}
                  fill
                  sizes="128px"
                  className="object-cover"
                />

                {image.isMain && (
                  <span className="absolute left-2 top-2 rounded-md bg-gray-950 px-2 py-1 text-xs font-semibold text-white">
                    {t('main')}
                  </span>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
                <label>
                  <span className="mb-2 block text-sm font-medium text-gray-700">
                    {t('alt')}
                  </span>

                  <input
                    value={image.alt ?? ''}
                    onChange={(event) =>
                      updateLocalImage(image.id, {
                        alt: event.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 outline-none focus:border-gray-900"
                  />
                </label>

                <label>
                  <span className="mb-2 block text-sm font-medium text-gray-700">
                    {t('sortOrder')}
                  </span>

                  <input
                    type="number"
                    min="0"
                    value={image.sortOrder}
                    onChange={(event) =>
                      updateLocalImage(image.id, {
                        sortOrder: Number(event.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 outline-none focus:border-gray-900"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-start gap-2 lg:w-36 lg:flex-col">
                <button
                  type="button"
                  disabled={savingId === image.id}
                  onClick={() => void handleSave(image)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  {t('save')}
                </button>

                {!image.isMain && (
                  <button
                    type="button"
                    disabled={savingId === image.id}
                    onClick={() => void handleSetMain(image.id)}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {t('setMain')}
                  </button>
                )}

                <AdminIconButton
                  action="delete"
                  label={deletingId === image.id ? t('deleting') : t('delete')}
                  disabled={
                    isUploading || savingId !== null || deletingId !== null
                  }
                  aria-busy={deletingId === image.id}
                  onClick={() => void handleDelete(image)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
