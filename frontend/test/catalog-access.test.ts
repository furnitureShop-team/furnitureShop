import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AxiosError, AxiosHeaders } from "axios";
import {
  getCatalogMutationErrorMessage,
} from "../src/lib/catalogMutationError.ts";

const messages = {
  unauthorized: "Session expired",
  forbidden: "Admin role required",
};

type CatalogAccessErrorKey = keyof typeof messages;

type TranslationFile = {
  CatalogAccess?: Partial<Record<CatalogAccessErrorKey, unknown>>;
};

const translate = (key: CatalogAccessErrorKey): string => messages[key];

function createHttpError(
  status: number,
  data: unknown = {},
): AxiosError<unknown> {
  const error = new AxiosError<unknown>("Request failed");

  error.response = {
    status,
    statusText: String(status),
    data,
    headers: {},
    config: {
      headers: new AxiosHeaders(),
    },
  };

  return error;
}

test("401 displays the session-expired message", () => {
  const result = getCatalogMutationErrorMessage(
    createHttpError(401),
    translate,
    "Save failed",
  );

  assert.equal(result, messages.unauthorized);
});

test("403 displays the admin-rights message", () => {
  const result = getCatalogMutationErrorMessage(
    createHttpError(403, { message: "Forbidden" }),
    translate,
    "Save failed",
  );

  assert.equal(result, messages.forbidden);
});

test("403 is determined by status even when the response body is empty", () => {
  const result = getCatalogMutationErrorMessage(
    createHttpError(403, null),
    translate,
    "Delete failed",
  );

  assert.equal(result, messages.forbidden);
});

for (const status of [400, 404, 409, 422, 500]) {
  test(`${status} preserves the operation-specific fallback`, () => {
    const result = getCatalogMutationErrorMessage(
      createHttpError(status),
      translate,
      "Original operation error",
    );

    assert.equal(result, "Original operation error");
  });
}

test("existing validation details can be preserved as the fallback", () => {
  const result = getCatalogMutationErrorMessage(
    createHttpError(400),
    translate,
    "Product name is required, Price must be positive",
  );

  assert.equal(
    result,
    "Product name is required, Price must be positive",
  );
});

test("network errors preserve the fallback", () => {
  const result = getCatalogMutationErrorMessage(
    new AxiosError("Network Error", "ERR_NETWORK"),
    translate,
    "Upload failed",
  );

  assert.equal(result, "Upload failed");
});

test("non-Axios errors and missing errors do not crash the handler", () => {
  const errors: unknown[] = [
    new Error("Unexpected error"),
    null,
    undefined,
  ];

  for (const error of errors) {
    assert.equal(
      getCatalogMutationErrorMessage(
        error,
        translate,
        "Operation failed",
      ),
      "Operation failed",
    );
  }
});

for (const locale of ["ru", "ky", "en"]) {
  test(`${locale} contains both catalog-access translations`, () => {
    const fileUrl = new URL(
      `../src/messages/${locale}.json`,
      import.meta.url,
    );

    const translations = JSON.parse(
      readFileSync(fileUrl, "utf8"),
    ) as TranslationFile;

    const keys: CatalogAccessErrorKey[] = [
      "unauthorized",
      "forbidden",
    ];

    for (const key of keys) {
      const value = translations.CatalogAccess?.[key];

      assert.ok(
        typeof value === "string",
        `${locale}: CatalogAccess.${key} must be a string`,
      );

      assert.ok(
        value.trim().length > 0,
        `${locale}: CatalogAccess.${key} must not be empty`,
      );
    }
  });
}