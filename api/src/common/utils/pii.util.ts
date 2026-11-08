export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return phone ?? null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `+${digits.slice(0, 3)} *** ** ${digits.slice(-2)}`;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return email ?? null;
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const head = local.slice(0, 1);
  return `${head}***@${domain}`;
}

export function maskName(name: string | null | undefined): string | null {
  if (!name) return name ?? null;
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p, i) => (i === 0 ? `${p.slice(0, 1)}***` : `${p.slice(0, 1)}.`))
    .join(' ');
}

export function maskAddress(address: string | null | undefined): string | null {
  if (!address) return address ?? null;
  const head = address.trim().split(/[,\s]+/)[0];
  return `${head} ***`;
}
