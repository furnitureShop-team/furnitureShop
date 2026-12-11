const loopback = '127.0.0.1';
const markerPrefix = 'furniture-shop-ingress-test:';
const maxStartupLineLength = 256;
const localUrl =
  /^[ \t]*-[ \t]+Local:[ \t]+http:\/\/(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})[ \t]*\r?$/;

function parseDatabaseUrl(value, variable) {
  if (!value?.trim()) {
    throw new Error(
      variable + ' is required for the disposable ingress test database',
    );
  }

  const url = URL.parse(value);
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error(variable + ' must be a PostgreSQL connection URL');
  }
  const port = Number(url.port);
  if (
    url.hostname !== loopback ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error(
      variable + ' must specify 127.0.0.1 and an explicit TCP port',
    );
  }
  if (!url.username || !url.password || url.href.includes('#')) {
    throw new Error(
      variable + ' must specify test credentials and omit the fragment',
    );
  }

  const params = [...url.searchParams];
  if (
    params.length > 1 ||
    params.some(([key, value]) => key !== 'schema' || value !== 'public')
  ) {
    throw new Error(
      variable + ' only accepts the optional schema=public parameter',
    );
  }
  return url;
}

export function readIngressTestDatabase(env) {
  const url = parseDatabaseUrl(env.TEST_DATABASE_URL, 'TEST_DATABASE_URL');
  const migrationUrl = parseDatabaseUrl(env.DATABASE_URL, 'DATABASE_URL');
  const name = env.INGRESS_TEST_DATABASE_NAME ?? '';
  const token = env.INGRESS_TEST_DATABASE_TOKEN ?? '';

  if (
    !/^[a-z][a-z0-9_]{0,62}$/.test(name) ||
    ['postgres', 'template0', 'template1'].includes(name) ||
    url.pathname !== '/' + name
  ) {
    throw new Error(
      'TEST_DATABASE_URL must name the provisioned INGRESS_TEST_DATABASE_NAME',
    );
  }
  if (url.href !== migrationUrl.href) {
    throw new Error(
      'DATABASE_URL and TEST_DATABASE_URL must identify the same disposable PostgreSQL database',
    );
  }
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new Error(
      'Set INGRESS_TEST_DATABASE_TOKEN when provisioning the disposable PostgreSQL database',
    );
  }

  return { url: url.href, name, marker: markerPrefix + token };
}

export function assertIngressTestDatabaseIdentity(rows, database) {
  const [identity] = rows;
  if (
    rows.length !== 1 ||
    identity.name !== database.name ||
    identity.marker !== database.marker ||
    identity.usesTcp !== true
  ) {
    throw new Error(
      'PostgreSQL did not verify as the provisioned ingress test database',
    );
  }
}

export async function verifyIngressTestDatabase(database) {
  let client;
  let identities;
  try {
    const { PrismaClient } = await import('@prisma/client');
    client = new PrismaClient({ datasourceUrl: database.url });
    identities = await client.$queryRaw`
      SELECT d.datname::text AS name,
             pg_catalog.shobj_description(d.oid, 'pg_database') AS marker,
             pg_catalog.inet_server_addr() IS NOT NULL AS "usesTcp"
        FROM pg_catalog.pg_database AS d
       WHERE d.datname = pg_catalog.current_database()
    `;
  } catch {
    throw new Error(
      'Could not read the identity of the disposable ingress test database',
    );
  } finally {
    await client?.$disconnect().catch(() => {
      throw new Error('Could not close the test database identity connection');
    });
  }
  assertIngressTestDatabaseIdentity(identities, database);
}

export function createNextPortReader() {
  let remainder = '';
  let port;

  return (chunk) => {
    if (port !== undefined) return port;

    const lines = chunk.split('\n');
    const tail = lines.pop();
    for (const line of lines) {
      if (
        remainder !== null &&
        remainder.length + line.length <= maxStartupLineLength
      ) {
        const match = (remainder + line).match(localUrl);
        if (match && Number(match[1]) <= 65535) {
          port = Number(match[1]);
          return port;
        }
      }
      remainder = '';
    }

    remainder =
      remainder !== null &&
      remainder.length + tail.length <= maxStartupLineLength
        ? remainder + tail
        : null;
    return port;
  };
}
