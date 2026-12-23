type MailEnvironment = Record<string, string | undefined>;

export function getPasswordResetMailConfig(env: MailEnvironment = process.env) {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim();
  const username = env.SMTP_USER?.trim();
  const password = env.SMTP_PASSWORD;
  if (!host && !from && !username && !password) return undefined;
  const portText = env.SMTP_PORT?.trim() || '1025';
  const port = Number(portText);
  const secure = env.SMTP_SECURE?.trim().toLowerCase();
  if (
    !host ||
    !from ||
    !/^\d+$/.test(portText) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error(
      'Password recovery requires SMTP_HOST, SMTP_FROM and a valid SMTP_PORT',
    );
  }
  if (secure && secure !== 'true' && secure !== 'false')
    throw new Error('SMTP_SECURE must be true or false');
  if (Boolean(username) !== Boolean(password))
    throw new Error('SMTP_USER and SMTP_PASSWORD must be configured together');
  return {
    from,
    transport: {
      host,
      port,
      secure: secure === 'true',
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(username && password
        ? { auth: { user: username, pass: password } }
        : {}),
    },
  };
}

// Transport messages and responses may contain recipients, credentials or links.
export function describePasswordResetMailFailure(error: unknown): string {
  const codes = new Set([
    'ECONFIG',
    'ECONNECTION',
    'ETIMEDOUT',
    'EAUTH',
    'ESOCKET',
    'ECONNREFUSED',
    'EDNS',
    'ETLS',
    'EPROTOCOL',
    'ENOTFOUND',
    'EENVELOPE',
    'EMESSAGE',
    'ESTREAM',
  ]);
  if (!error || typeof error !== 'object') return 'UNKNOWN';
  const { code, responseCode } = error as {
    code?: unknown;
    responseCode?: unknown;
  };
  const safeCode =
    typeof code === 'string' && codes.has(code) ? code : 'UNKNOWN';
  const safeResponse =
    typeof responseCode === 'number' &&
    Number.isInteger(responseCode) &&
    responseCode >= 400 &&
    responseCode <= 599
      ? `/${responseCode}`
      : '';
  return `${safeCode}${safeResponse}`;
}
