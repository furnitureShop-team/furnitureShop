"use client";

import { type SubmitEvent, useEffect, useState } from "react";
import {
  type AdminBanner,
  createAdminBanner,
  deleteAdminBanner,
  getAdminBanners,
  updateAdminBanner
} from "@/lib/adminBannersApi";
import { useTranslations } from "next-intl";
import { getCatalogMutationErrorMessage } from "@/lib/catalogMutationError";

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<AdminBanner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [title, setTitle] = useState("");
  const [image, setImage] = useState("");
  const [alt, setAlt] = useState("");
  const [link, setLink] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [updatingBannerId, setUpdatingBannerId] = useState<string | null>(null);

  const accessT = useTranslations("CatalogAccess");
  const t = useTranslations("AdminBanners");

  useEffect(() => {
    let isCancelled = false;

    getAdminBanners()
      .then((data) => {
        if (!isCancelled) {
          setBanners(data);
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load banners:",
          error,
        );

        if (!isCancelled) {
          setError(
            t("loadError"),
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
  }, [t]);

  const resetForm = () => {
    setEditingBannerId(null);
    setTitle("");
    setImage("");
    setAlt("");
    setLink("");
    setSortOrder(0);
    setIsActive(true);
  };

  const handleEdit = (banner: AdminBanner) => {
    setEditingBannerId(banner.id);
    setTitle(banner.title);
    setImage(banner.image);
    setAlt(banner.alt ?? "");
    setLink(banner.link ?? "");
    setSortOrder(banner.sortOrder);
    setIsActive(banner.isActive);
    setError("");
    setSuccess("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleCancelEdit = () => {
    resetForm();
    setError("");
    setSuccess("");
  };

  const handleSubmit = async (
    e: SubmitEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();

    try {
      setIsSubmitting(true);
      setError("");
      setSuccess("");

      const payload = {
        title,
        image,
        alt: alt || undefined,
        link: link || undefined,
        isActive,
        sortOrder,
      };

      const wasEditing = editingBannerId !== null;

      if (editingBannerId) {
        await updateAdminBanner(editingBannerId, {
          ...payload,
          link: link.trim() || null,
          alt: alt.trim() || null,
        });
      } else {
        await createAdminBanner(payload);
      }

      const updatedBanners = await getAdminBanners();

      setBanners(updatedBanners);
      setSuccess(wasEditing
        ? t("updateSuccess")
        : t("createSuccess"),
      );

      resetForm();
    } catch (requestError) {
      console.error(
        "Failed to save banner:",
        requestError,
      );

      setSuccess("");
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          t("saveError"),
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">
          {t("loading")}
        </p>
      </div>
    );
  }

  const handleToggleActive = async (
    banner: AdminBanner,
  ) => {
    try {
      setUpdatingBannerId(banner.id);
      setError("");
      setSuccess("");

      const updatedBanner =
        await updateAdminBanner(
          banner.id,
          {
            isActive: !banner.isActive,
          },
        );

      setBanners((currentBanners) =>
        currentBanners.map((currentBanner) =>
          currentBanner.id === updatedBanner.id
            ? updatedBanner
            : currentBanner,
        ),
      );

      setSuccess(t(updatedBanner.isActive ? "activatedSuccess" : "deactivatedSuccess"));
    } catch (requestError) {
      console.error(
        "Failed to update banner status:",
        requestError,
      );

      setSuccess("");
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          t("statusUpdateError"),
        ),
      );
    } finally {
      setUpdatingBannerId(null);
    }
  };

  const handleDelete = async (
    banner: AdminBanner,
  ) => {
    const confirmed = window.confirm(
      t("deleteConfirm", {title: banner.title}),
    );

    if (!confirmed) {
      return;
    }

    try {
      setError("");
      setSuccess("");

      await deleteAdminBanner(banner.id);

      setBanners((currentBanners) =>
        currentBanners.filter((currentBanner) =>
          currentBanner.id !== banner.id,
        ),
      );

      if (editingBannerId === banner.id) {
        resetForm();
      }

      setSuccess(t("deleteSuccess"));
    } catch (requestError) {
      console.error(
        "Failed to delete banner:",
        requestError,
      );

      setSuccess("");
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          t("deleteError"),
        ),
      );
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {t("title")}
        </h1>

        <p className="mt-2 text-gray-600">
          {t("description")}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-6"
      >
        <h2 className="text-xl font-semibold text-gray-900">
          {editingBannerId
            ? t("editBanner")
            : t("createBanner")}
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="banner-title"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("titleField")}
            </label>

            <input
              id="banner-title"
              name="title"
              value={title}
              onChange={(event) =>
                setTitle(event.target.value)
              }
              required
              maxLength={255}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-image"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("imageUrl")}
            </label>

            <input
              id="banner-image"
              name="image"
              value={image}
              onChange={(event) =>
                setImage(event.target.value)
              }
              required
              placeholder="http://localhost:3001/static/demo/banner.webp"
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-alt"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("altText")}
            </label>

            <input
              id="banner-alt"
              name="alt"
              value={alt}
              onChange={(event) =>
                setAlt(event.target.value)
              }
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-link"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("link")}
            </label>

            <input
              id="banner-link"
              name="link"
              value={link}
              onChange={(event) =>
                setLink(event.target.value)
              }
              placeholder="/catalog"
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="banner-sort-order"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("sortOrder")}
            </label>

            <input
              id="banner-sort-order"
              name="sortOrder"
              type="number"
              min={0}
              value={sortOrder}
              onChange={(event) =>
                setSortOrder(
                  Number(event.target.value),
                )
              }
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
                onChange={(event) =>
                  setIsActive(
                    event.target.checked,
                  )
                }
                className="h-4 w-4"
              />

              <span className="text-sm font-medium text-gray-700">
                {t("active")}
              </span>
            </label>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}

        {success && (
          <p className="mt-4 text-sm text-green-600">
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
              ? t("saving")
              : editingBannerId
                ? t("saveChanges")
                : t("createBanner")}
          </button>

          {editingBannerId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="rounded-xl border border-gray-300 px-5 py-3 font-medium text-gray-700"
            >
              {t("cancel")}
            </button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {banners.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            {t("empty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr className="border-b border-gray-200 text-left">
                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("titleField")}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("image")}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("status")}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("order")}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("link")}
                  </th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase text-gray-500">
                    {t("actions")}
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
                      <span className="break-all">
                        {banner.image}
                      </span>
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={
                          banner.isActive
                            ? "rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-700"
                            : "rounded-full bg-gray-100 px-3 py-1 text-sm font-medium text-gray-600"
                        }
                      >
                        {banner.isActive
                          ? t("active")
                          : t("inactive")}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {banner.sortOrder}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-600">
                      {banner.link || "—"}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleEdit(banner)}
                          className="text-sm font-medium text-blue-600 hover:text-blue-800"
                        >
                          {t("edit")}
                        </button>

                        <button
                          type="button"
                          disabled={
                            updatingBannerId === banner.id
                          }
                          onClick={() =>
                            void handleToggleActive(banner)
                          }
                          className="text-sm font-medium text-amber-600 hover:text-amber-800 disabled:opacity-50"
                        >
                          {updatingBannerId === banner.id
                            ? t("saving")
                            : banner.isActive
                              ? t("disable")
                              : t("enable")}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleDelete(banner)
                          }
                          className="text-sm font-medium text-red-600 hover:text-red-800"
                        >
                          {t("delete")}
                        </button>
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
