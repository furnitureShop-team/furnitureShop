"use client";

import { type SubmitEvent, useEffect, useState } from "react";
import {
  type AdminCategory,
  type CategorySegment,
  createAdminCategory,
  deleteAdminCategory,
  getAdminCategories,
  updateAdminCategory
} from "@/lib/adminCategoriesApi";
import { useTranslations } from "next-intl";
import { getCatalogMutationErrorMessage } from "@/lib/catalogMutationError";

interface CategoryRowProps {
  category: AdminCategory;
  level?: number;
  onEdit: (category: AdminCategory) => void;
  onDelete: (category: AdminCategory) => void;
}

function CategoryRow({ category, level = 0, onEdit, onDelete }: CategoryRowProps) {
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
            {level > 0 && (
              <span className="mr-2 text-gray-400">
                ↳
              </span>
            )}

            {category.name}
          </div>
        </td>

        <td className="px-4 py-4 text-sm text-gray-600">
          {category.slug}
        </td>

        <td className="px-4 py-4 text-sm text-gray-600">
          {category.segment ?? "—"}
        </td>

        <td className="px-4 py-4 text-sm text-gray-600">
          {category.parentId ?? "—"}
        </td>

        <td className="px-4 py-4">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onEdit(category)}
              className="text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              Edit
            </button>

            <button
              type="button"
              onClick={() => onDelete(category)}
              className="text-sm font-medium text-red-600 hover:text-red-800"
            >
              Delete
            </button>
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
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [segment, setSegment] = useState<CategorySegment>("COMMON");
  const [parentId, setParentId] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);

  const accessT = useTranslations("CatalogAccess");

  useEffect(() => {
    let isCancelled = false;

    getAdminCategories()
      .then((data) => {
        if (!isCancelled) {
          setCategories(data);
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load categories:",
          error,
        );

        if (!isCancelled) {
          setError(
            "Failed to load categories.",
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

  const handleEdit = (category: AdminCategory) => {
    setEditingCategoryId(category.id);
    setName(category.name);
    setSlug(category.slug);
    setSegment(category.segment ?? "COMMON");
    setParentId(category.parentId ?? "");
    setError("");
    setSuccess("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleDelete = async (
    category: AdminCategory,
  ) => {
    const confirmed = window.confirm(
      `Delete category "${category.name}"?`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setError("");
      setSuccess("");

      await deleteAdminCategory(category.id);

      const updatedCategories = await getAdminCategories();

      setCategories(updatedCategories);

      setSuccess("Category deleted successfully.");
    } catch (requestError) {
      console.error(
        "Failed to delete category:",
        requestError,
      );

      setSuccess("");
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          "Failed to delete category. It may contain products or child categories.",
        ),
      );
    }
  };

  const handleCancelEdit = () => {
    setEditingCategoryId(null);
    setName("");
    setSlug("");
    setSegment("COMMON");
    setParentId("");
    setError("");
    setSuccess("");
  };

  const handleSubmit = async (
    event: SubmitEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    try {
      setIsSubmitting(true);
      setError("");
      setSuccess("");

      const payload = { name, slug, segment, parentId: parentId || null };

      if (editingCategoryId) {
        await updateAdminCategory(editingCategoryId,payload);
      } else {
        await createAdminCategory(payload);
      }

      setSuccess(
        editingCategoryId
          ? "Category updated successfully."
          : "Category created successfully.",
      );

      setEditingCategoryId(null);
      setName("");
      setSlug("");
      setSegment("COMMON");
      setParentId("");

      const updatedCategories = await getAdminCategories();

      setCategories(updatedCategories);
    } catch (requestError) {
      console.error(
        "Failed to save category:",
        requestError,
      );

      setSuccess("");
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          "Failed to save category.",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const rootCategories =
    categories.filter(
      (category) =>
        category.parentId === null,
    );

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">
          Loading categories...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          Categories
        </h1>

        <p className="mt-2 text-gray-600">
          Manage catalog categories and their
          hierarchy.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-6"
      >
        <h2 className="text-xl font-semibold text-gray-900">
          {editingCategoryId
            ? "Edit category"
            : "Create category"}
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="category-name"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Name
            </label>

            <input
              id="category-name"
              name="name"
              value={name}
              onChange={(event) =>
                setName(event.target.value)
              }
              required
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </div>

          <div>
            <label
              htmlFor="category-slug"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Slug
            </label>

            <input
              id="category-slug"
              name="slug"
              value={slug}
              onChange={(event) =>
                setSlug(event.target.value)
              }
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
              Segment
            </label>

            <select
              id="category-segment"
              name="segment"
              value={segment}
              onChange={(event) =>
                setSegment(
                  event.target
                    .value as CategorySegment,
                )
              }
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            >
              <option value="COMMON">
                COMMON
              </option>
              <option value="HOME">
                HOME
              </option>
              <option value="OFFICE">
                OFFICE
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="category-parent"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Parent
            </label>

            <select
              id="category-parent"
              name="parentId"
              value={parentId}
              onChange={(event) =>
                setParentId(
                  event.target.value,
                )
              }
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            >
              <option value="">
                No parent
              </option>

              {rootCategories.map(
                (category) => (
                  <option
                    key={category.id}
                    value={category.id}
                  >
                    {category.name}
                  </option>
                ),
              )}
            </select>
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
              ? "Saving..."
              : editingCategoryId
                ? "Save changes"
                : "Create category"}
          </button>

          {editingCategoryId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="rounded-xl border border-gray-300 px-5 py-3 font-medium text-gray-700"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {rootCategories.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            No categories found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
              <tr className="border-b border-gray-200 text-left">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Name
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Slug
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Segment
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Parent ID
                </th>

                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Actions
                </th>
              </tr>
              </thead>



              <tbody>
              {rootCategories.map(
                (category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                ),
              )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}