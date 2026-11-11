import type { AdminCategory } from './adminCategoriesApi';

export interface AdminCategoryParentOption {
  category: AdminCategory;
  level: number;
}

export function getAdminCategoryParentOptions(
  categories: AdminCategory[],
  editingCategoryId: string | null,
): AdminCategoryParentOption[] {
  const categoriesById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const childrenByParentId = new Map<string, AdminCategory[]>();

  for (const category of categories) {
    if (!category.parentId) {
      continue;
    }

    const siblings = childrenByParentId.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParentId.set(category.parentId, siblings);
  }

  const excludedIds = new Set<string>();

  if (editingCategoryId) {
    const pendingIds = [editingCategoryId];

    while (pendingIds.length > 0) {
      const categoryId = pendingIds.pop();

      if (!categoryId || excludedIds.has(categoryId)) {
        continue;
      }

      excludedIds.add(categoryId);
      pendingIds.push(
        ...(childrenByParentId.get(categoryId) ?? []).map(
          (category) => category.id,
        ),
      );
    }
  }

  return categories
    .filter((category) => !excludedIds.has(category.id))
    .map((category) => {
      const seenIds = new Set([category.id]);
      let parentId = category.parentId;
      let level = 0;

      while (parentId && !seenIds.has(parentId)) {
        const parent = categoriesById.get(parentId);

        if (!parent) {
          break;
        }

        seenIds.add(parent.id);
        level += 1;
        parentId = parent.parentId;
      }

      return { category, level };
    });
}
