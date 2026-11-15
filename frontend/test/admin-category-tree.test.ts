import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdminCategoryTree } from '../src/lib/adminCategoryTree.ts';
import type { AdminCategory } from '../src/lib/adminCategoriesApi.ts';

const categories: AdminCategory[] = [
  { id: 'root-a', name: 'Root A', slug: 'root-a', parentId: null },
  { id: 'child', name: 'Child', slug: 'child', parentId: 'root-a' },
  {
    id: 'grandchild',
    name: 'Grandchild',
    slug: 'grandchild',
    parentId: 'child',
  },
  { id: 'root-b', name: 'Root B', slug: 'root-b', parentId: null },
];

test('builds nested categories from a flat list at any depth', () => {
  const tree = buildAdminCategoryTree(categories);

  assert.deepEqual(tree, [
    {
      ...categories[0],
      children: [
        {
          ...categories[1],
          children: [{ ...categories[2], children: [] }],
        },
      ],
    },
    { ...categories[3], children: [] },
  ]);
});

test('keeps descendants attached when a parent changes its parentId', () => {
  const movedCategories = categories.map((category) =>
    category.id === 'root-a' ? { ...category, parentId: 'root-b' } : category,
  );
  const tree = buildAdminCategoryTree(movedCategories);

  assert.deepEqual(tree, [
    {
      ...categories[3],
      children: [
        {
          ...categories[0],
          parentId: 'root-b',
          children: [
            {
              ...categories[1],
              children: [{ ...categories[2], children: [] }],
            },
          ],
        },
      ],
    },
  ]);
});
