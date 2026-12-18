import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertIngressTestDatabaseIdentity,
  createNextPortReader,
  readIngressTestDatabase,
} from './auth-login-ingress-support.mjs';

const name = 'furniture_shop_ingress_test';
const token = 'a'.repeat(64);
const url =
  'postgresql://ingress_test:synthetic-only@127.0.0.1:55432/' +
  name +
  '?schema=public';
const testEnvironment = {
  DATABASE_URL: url,
  TEST_DATABASE_URL: url,
  INGRESS_TEST_DATABASE_NAME: name,
  INGRESS_TEST_DATABASE_TOKEN: token,
};

test('ingress requires TEST_DATABASE_URL without falling back to DATABASE_URL', () => {
  assert.throws(
    () =>
      readIngressTestDatabase({
        ...testEnvironment,
        TEST_DATABASE_URL: undefined,
      }),
    /TEST_DATABASE_URL is required/,
  );
});

for (const [description, invalidUrl, message] of [
  [
    'an invalid protocol',
    url.replace('postgresql:', 'mysql:'),
    /PostgreSQL connection URL/,
  ],
  [
    'a remote host',
    url.replace('127.0.0.1', 'db.example.test'),
    /127\.0\.0\.1/,
  ],
  ['an implicit port', url.replace(':55432', ''), /explicit TCP port/],
  ['port zero', url.replace(':55432', ':0'), /explicit TCP port/],
  [
    'a socket parameter',
    url + '&host=%2Ftmp%2Fsynthetic-socket',
    /schema=public/,
  ],
  ['an unapproved option', url + '&options=synthetic', /schema=public/],
  ['a duplicate schema parameter', url + '&schema=public', /schema=public/],
  [
    'an unexpected database',
    url.replace(name, 'furniture_shop'),
    /provisioned INGRESS_TEST_DATABASE_NAME/,
  ],
]) {
  test('ingress rejects ' + description, () => {
    assert.throws(
      () =>
        readIngressTestDatabase({
          ...testEnvironment,
          TEST_DATABASE_URL: invalidUrl,
        }),
      (error) =>
        message.test(error.message) &&
        !error.message.includes('synthetic-only'),
    );
  });
}

test('ingress rejects disagreement between migration and test targets', () => {
  assert.throws(
    () =>
      readIngressTestDatabase({
        ...testEnvironment,
        DATABASE_URL: url.replace(':55432', ':55433'),
      }),
    /must identify the same disposable PostgreSQL database/,
  );
});

test('ingress requires a provisioned database name and token', () => {
  assert.throws(
    () =>
      readIngressTestDatabase({
        ...testEnvironment,
        INGRESS_TEST_DATABASE_NAME: undefined,
      }),
    /provisioned INGRESS_TEST_DATABASE_NAME/,
  );
  assert.throws(
    () =>
      readIngressTestDatabase({
        ...testEnvironment,
        INGRESS_TEST_DATABASE_TOKEN: undefined,
      }),
    /Set INGRESS_TEST_DATABASE_TOKEN/,
  );
});

const identity = {
  name,
  marker: 'furniture-shop-ingress-test:' + token,
  usesTcp: true,
};
for (const [description, rows] of [
  ['no catalog identity', []],
  ['a working database name', [{ ...identity, name: 'furniture_shop' }]],
  ['an unmarked database', [{ ...identity, marker: null }]],
  [
    'a stale provisioning marker',
    [{ ...identity, marker: 'furniture-shop-ingress-test:' + 'b'.repeat(64) }],
  ],
  ['a socket connection', [{ ...identity, usesTcp: false }]],
]) {
  test('ingress rejects ' + description, () => {
    assert.throws(
      () =>
        assertIngressTestDatabaseIdentity(
          rows,
          readIngressTestDatabase(testEnvironment),
        ),
      /did not verify as the provisioned ingress test database/,
    );
  });
}

test('ingress accepts the named TCP database with the matching provisioning marker', () => {
  const database = readIngressTestDatabase(testEnvironment);
  assert.deepEqual(database, { url, name, marker: identity.marker });
  assertIngressTestDatabaseIdentity([identity], database);
});

const local = '  - Local:        http://127.0.0.1:';
for (const [description, chunks, expected] of [
  ['a complete line', [local + '56234\n'], [56234]],
  ['a split port', [local + '56', '234\n'], [undefined, 56234]],
  [
    'a split startup line',
    ['  - Lo', 'cal: http://localhost:', '5', '6234', '\n'],
    [undefined, undefined, undefined, undefined, 56234],
  ],
  [
    'multiple lines',
    ['Starting...\n' + local + '56234\nNetwork: http://127.0.0.1:12345\n'],
    [56234],
  ],
  ['CRLF split across chunks', [local + '56234\r', '\n'], [undefined, 56234]],
  [
    'unrelated addresses and numbers',
    ['Running on 127.0.0.1:56234\nother Local: http://127.0.0.1:56234\n'],
    [undefined],
  ],
  [
    'invalid ports',
    [local + '0\n' + local + '65536\n' + local + '56text\n', local + '65535\n'],
    [undefined, 65535],
  ],
  ['an incomplete line', [local + '56234'], [undefined]],
  [
    'a duplicate startup line',
    [local + '56234\n', local + '12345\n'],
    [56234, 56234],
  ],
  [
    'an overflowing unfinished line',
    ['x'.repeat(18_000), local + '12345\n', local + '56234\n'],
    [undefined, undefined, 56234],
  ],
]) {
  test('Next.js stdout handles ' + description, () => {
    const read = createNextPortReader();
    assert.deepEqual(chunks.map(read), expected);
  });
}
