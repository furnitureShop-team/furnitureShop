import axios from "axios";

type CatalogAccessErrorKey = "unauthorized" | "forbidden";

type CatalogAccessTranslator = (
  key: CatalogAccessErrorKey,
) => string;

export function getCatalogMutationErrorMessage(
  error: unknown,
  translate: CatalogAccessTranslator,
  fallback: string,
): string {
  if (!axios.isAxiosError(error)) {
    return fallback;
  }

  const status = error.response?.status;

  if (status === 401) {
    return translate("unauthorized");
  }

  if (status === 403) {
    return translate("forbidden");
  }

  return fallback;
}