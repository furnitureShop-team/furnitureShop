import 'reflect-metadata';
import { randomBytes } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl?.trim()) {
  throw new Error(
    'TEST_DATABASE_URL is required. Set it to a dedicated PostgreSQL test database.',
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = databaseUrl;

process.env.JWT_SECRET = randomBytes(48).toString('base64url');
process.env.JWT_REFRESH_SECRET = randomBytes(48).toString('base64url');

process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.BCRYPT_SALT_ROUNDS = '10';
