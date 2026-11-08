export type CategorySegment = 'HOME' | 'OFFICE' | 'COMMON';

export interface Category {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  segment: CategorySegment;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

// категория с детьми для дерева каталога
export interface CategoryTree extends Category {
  children: CategoryTree[];
}

// категория с товарами для страницы категории
export interface CategoryWithProducts extends Category {
  products: import('./product').Product[];
}
