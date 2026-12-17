export function parseTrustProxy(value: string | undefined): boolean | string {
  const normalized = value?.trim();

  if (!normalized) {
    return false;
  }

  const lower = normalized.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;

  if (/^\d+$/.test(normalized)) {
    throw new Error(
      'TRUST_PROXY must identify trusted proxy addresses or networks; numeric hop counts are unsafe',
    );
  }

  return normalized;
}
