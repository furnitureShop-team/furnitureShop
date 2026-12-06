import axios from 'axios';

type ValidationMessageTranslator = (message: string) => string | undefined;

export function getAdminBadRequestErrorMessage(
  error: unknown,
  fallback: string,
  translateMessage: ValidationMessageTranslator,
): string {
  if (!axios.isAxiosError(error) || error.response?.status !== 400) {
    return fallback;
  }

  const responseData: unknown = error.response.data;
  if (typeof responseData !== 'object' || responseData === null) {
    return fallback;
  }

  const rawMessages = (responseData as { message?: unknown }).message;
  const messages =
    typeof rawMessages === 'string'
      ? [rawMessages]
      : Array.isArray(rawMessages)
        ? rawMessages.filter(
            (message): message is string =>
              typeof message === 'string' && message.trim().length > 0,
          )
        : [];

  if (messages.length === 0) {
    return fallback;
  }

  const localizedMessages = messages
    .map(translateMessage)
    .filter((message): message is string => message !== undefined);

  if (localizedMessages.length === 0) {
    return fallback;
  }

  return [...new Set(localizedMessages)].join(' ');
}
