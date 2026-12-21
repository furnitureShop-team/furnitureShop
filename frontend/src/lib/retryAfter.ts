export function retryAfterMilliseconds(value: string | null): number {
  if (!value) return 60_000;
  const normalized = value.trim();
  if (/^\d+$/.test(normalized)) {
    return Number(normalized) * 1_000;
  }
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp)
    ? Math.max(0, timestamp - Date.now())
    : 60_000;
}
