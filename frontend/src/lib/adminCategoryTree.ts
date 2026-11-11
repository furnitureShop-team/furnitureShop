import type { AdminCategory } from './adminCategoriesApi.ts';

export function buildAdminCategoryTree(
  categories: AdminCategory[],
): AdminCategory[] {
  const categoriesById = new Map(
    categories.map((category) => [
      category.id,
      { ...category, children: [] as AdminCategory[] },
    ]),
  );
  const roots: AdminCategory[] = [];

  for (const category of categoriesById.values()) {
    const parent = category.parentId
      ? categoriesById.get(category.parentId)
      : undefined;

    if (parent && parent.id !== category.id) {
      parent.children?.push(category);
    } else {
      roots.push(category);
    }
  }

  return roots;
}
