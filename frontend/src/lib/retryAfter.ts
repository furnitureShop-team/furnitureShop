export function retryAfterMilliseconds(value: string | null): number {
  if (value === null || value.trim() === '') return 60_000;
  const normalized = value.trim();
  const seconds = /^\d+$/.test(normalized) ? Number(normalized) : NaN;
  const milliseconds = Number.isFinite(seconds)
    ? seconds * 1000
    : /[a-z]/i.test(normalized)
      ? Date.parse(normalized) - Date.now()
      : NaN;
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 60_000;
}
