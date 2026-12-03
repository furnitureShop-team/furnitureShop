import assert from 'node:assert/strict';
import test from 'node:test';
import { getAdminCategoryParentOptions } from '../src/lib/adminCategoryParents.ts';
import type { AdminCategory } from '../src/lib/adminCategoriesApi.ts';

const categories: AdminCategory[] = [
  {
    id: 'root-a',
    name: 'Root A',
    slug: 'root-a',
    parentId: null,
    children: [
      {
        id: 'child-a',
        name: 'Child A',
        slug: 'child-a',
        parentId: 'root-a',
        children: [
          {
            id: 'grandchild-a',
            name: 'Grandchild A',
            slug: 'grandchild-a',
            parentId: 'child-a',
            children: [],
          },
        ],
      },
    ],
  },
  {
    id: 'root-b',
    name: 'Root B',
    slug: 'root-b',
    parentId: null,
    children: [
      {
        id: 'child-b',
        name: 'Child B',
        slug: 'child-b',
        parentId: 'root-b',
        children: [],
      },
    ],
  },
];

test('offers all existing categories as parents when creating a category', () => {
  const options = getAdminCategoryParentOptions(categories, null);

  assert.deepEqual(
    options.map(({ category, level }) => [category.id, level]),
    [
      ['root-a', 0],
      ['child-a', 1],
      ['grandchild-a', 2],
      ['root-b', 0],
      ['child-b', 1],
    ],
  );
});

test('excludes the edited category and all descendants from parent options', () => {
  const options = getAdminCategoryParentOptions(categories, 'root-a');

  assert.deepEqual(
    options.map(({ category, level }) => [category.id, level]),
    [
      ['root-b', 0],
      ['child-b', 1],
    ],
  );
});

test('keeps the existing parent option when editing a third-level category', () => {
  const options = getAdminCategoryParentOptions(categories, 'grandchild-a');

  assert.deepEqual(
    options.map(({ category, level }) => [category.id, level]),
    [
      ['root-a', 0],
      ['child-a', 1],
      ['root-b', 0],
      ['child-b', 1],
    ],
  );
});
