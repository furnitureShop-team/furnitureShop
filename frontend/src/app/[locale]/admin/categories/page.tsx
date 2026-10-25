"use client";

import { type SubmitEvent, useEffect, useState } from "react";
import { type AdminCategory, type CategorySegment, createAdminCategory, getAdminCategories} from "@/lib/adminCategoriesApi";

interface CategoryRowProps {
  category: AdminCategory;
  level?: number;
}

function CategoryRow({ category, level = 0 }: CategoryRowProps) {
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
      </tr>

      {category.children?.map((child) => (
        <CategoryRow
          key={child.id}
          category={child}
          level={level + 1}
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

  const handleSubmit = async (
    event: SubmitEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    try {
      setIsSubmitting(true);
      setError("");
      setSuccess("");

      await createAdminCategory({
        name,
        slug,
        segment,
        parentId: parentId || null,
      });

      setName("");
      setSlug("");
      setSegment("COMMON");
      setParentId("");

      setSuccess(
        "Category created successfully.",
      );

      const updatedCategories = await getAdminCategories();

      setCategories(updatedCategories);
    } catch (error) {
      console.error(
        "Failed to create category:",
        error,
      );

      setError(
        "Failed to create category.",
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
          Create category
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
          <p className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}

        {success && (
          <p className="mt-4 text-sm text-green-600">
            {success}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-6 rounded-xl bg-gray-950 px-5 py-3 font-medium text-white disabled:opacity-50"
        >
          {isSubmitting
            ? "Creating..."
            : "Create category"}
        </button>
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
              </tr>
              </thead>

              <tbody>
              {rootCategories.map(
                (category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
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