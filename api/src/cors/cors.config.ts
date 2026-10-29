export function getCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const value = env.CORS_ORIGINS;

  if (!value?.trim()) {
    throw new Error('CORS_ORIGINS must contain at least one allowed origin');
  }

  const origins = [
    ...new Set(
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  ];

  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one allowed origin');
  }

  for (const origin of origins) {
    let url: URL;

    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }

    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error(
        `Invalid CORS origin: ${origin}. Use an HTTP(S) origin without a path or trailing slash`,
      );
    }
  }

  return origins;
}
