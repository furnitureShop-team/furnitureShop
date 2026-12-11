export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const value = config.PUBLIC_API_URL;

  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(
      'Invalid configuration: PUBLIC_API_URL must be configured. ' +
        'Example: http://localhost:3001',
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(value);
  } catch {
    throw new Error(
      'Invalid configuration: PUBLIC_API_URL must be a valid HTTP(S) URL',
    );
  }

  if (
    !['http:', 'https:'].includes(parsedUrl.protocol) ||
    parsedUrl.pathname !== '/' ||
    parsedUrl.search ||
    parsedUrl.hash ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw new Error(
      'Invalid configuration: PUBLIC_API_URL must be an HTTP(S) origin without a path, query, or credentials',
    );
  }

  return {
    ...config,
    PUBLIC_API_URL: parsedUrl.origin,
  };
}
