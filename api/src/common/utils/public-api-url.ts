export function getPublicApiOrigin(): string {
  const value = process.env.PUBLIC_API_URL;

  if (!value || value !== value.trim()) {
    throw new Error('PUBLIC_API_URL must be configured without whitespace');
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('PUBLIC_API_URL must be a valid HTTP(S) origin');
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error('PUBLIC_API_URL must be an HTTP(S) origin without a path');
  }

  return url.origin;
}
