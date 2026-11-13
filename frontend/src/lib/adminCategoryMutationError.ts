import axios from 'axios';

type SlugConflictTranslator = (slug: string) => string;

export function getAdminCategoryMutationErrorMessage(
  error: unknown,
  fallback: string,
  translateSlugConflict: SlugConflictTranslator,
): string {
  if (!axios.isAxiosError(error)) {
    return fallback;
  }

  const status = error.response?.status;

  if (!status || status >= 500) {
    return fallback;
  }

  const responseData: unknown = error.response?.data;

  if (typeof responseData !== 'object' || responseData === null) {
    return fallback;
  }

  const message = (responseData as { message?: unknown }).message;

  if (typeof message === 'string' && message.trim()) {
    const slugConflict = message.match(
      /^Category with slug "([^"]+)" already exists$/i,
    );

    if (slugConflict) {
      return translateSlugConflict(slugConflict[1]);
    }

    return message;
  }

  if (Array.isArray(message)) {
    const messages = message.filter(
      (item): item is string =>
        typeof item === 'string' && item.trim().length > 0,
    );

    if (messages.length > 0) {
      return messages.join(' ');
    }
  }

  return fallback;
}
