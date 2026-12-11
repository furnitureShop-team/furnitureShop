import axios from 'axios';
import { getAdminBadRequestErrorMessage } from '@/lib/adminValidationError';

type SlugConflictTranslator = (slug: string) => string;
export type AdminCategoryValidationKey =
  | 'invalidName'
  | 'invalidSlug'
  | 'invalidImage'
  | 'invalidSegment'
  | 'invalidParent'
  | 'selfParent'
  | 'cyclicParent';

type ValidationTranslator = (key: AdminCategoryValidationKey) => string;

const CATEGORY_VALIDATION_KEYS: Record<string, AdminCategoryValidationKey> = {
  'Category name must be a string': 'invalidName',
  'Category name is required': 'invalidName',
  'Category name must not exceed 255 characters': 'invalidName',
  'Category slug must be a string': 'invalidSlug',
  'Category slug is required': 'invalidSlug',
  'Category slug must not exceed 255 characters': 'invalidSlug',
  'Category slug must contain lowercase letters or numbers separated by single hyphens':
    'invalidSlug',
  'Category image must be a string': 'invalidImage',
  'Category image must not exceed 2048 characters': 'invalidImage',
  'Category segment must be HOME, OFFICE or COMMON': 'invalidSegment',
  'Parent ID must be a string': 'invalidParent',
  'Parent ID cannot be empty': 'invalidParent',
  'Category cannot be its own parent': 'selfParent',
  'Cannot set a descendant category as parent (cyclic dependency detected)':
    'cyclicParent',
};

export function getAdminCategoryMutationErrorMessage(
  error: unknown,
  fallback: string,
  translateSlugConflict: SlugConflictTranslator,
  translateValidation: ValidationTranslator,
): string {
  if (axios.isAxiosError(error) && error.response?.status === 409) {
    const responseData: unknown = error.response.data;
    const message =
      typeof responseData === 'object' && responseData !== null
        ? (responseData as { message?: unknown }).message
        : undefined;

    if (typeof message === 'string') {
      const slugConflict = message.match(
        /^Category with slug "([^"]+)" already exists$/i,
      );

      if (slugConflict) {
        return translateSlugConflict(slugConflict[1]);
      }
    }
  }

  return getAdminBadRequestErrorMessage(error, fallback, (message) => {
    const key = Object.hasOwn(CATEGORY_VALIDATION_KEYS, message)
      ? CATEGORY_VALIDATION_KEYS[message]
      : undefined;
    return key ? translateValidation(key) : undefined;
  });
}
