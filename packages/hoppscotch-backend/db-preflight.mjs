#!/usr/local/bin/node
// Run before `prisma migrate deploy` for an external database (the
// `default-no-db` Compose profile). Exits non-zero on settings that would
// migrate the wrong database or leave the app unable to start.
// Never prints DATABASE_URL, as it contains the password.
// @ts-check

import { createRequire } from 'module';
import process from 'process';

const EXAMPLE_KEY = 'data encryption key with 32 char';
const NOT_EXTERNAL_HOSTS = [
  'hoppscotch-db',
  'localhost',
  '127.0.0.1',
  '[::1]',
  '0.0.0.0',
];

function fail(message) {
  console.error(`db-preflight: ERROR: ${message}`);
  process.exit(1);
}

const { DATABASE_URL, DATA_ENCRYPTION_KEY } = process.env;

if (!DATABASE_URL) fail('DATABASE_URL is not set in .env');

let url;
try {
  url = new URL(DATABASE_URL);
} catch {
  fail(
    'DATABASE_URL is not a valid URL. Percent-encode special characters in the password.',
  );
}

if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
  fail('DATABASE_URL must start with postgresql://');
}

if (NOT_EXTERNAL_HOSTS.includes(url.hostname)) {
  fail(
    `DATABASE_URL points to "${url.hostname}", which is not reachable as an external database from a container. ` +
      'Use the database server hostname (host.docker.internal for the Docker host on Docker Desktop).',
  );
}

const connectTimeout = url.searchParams.get('connect_timeout');
if (connectTimeout !== null && Number(connectTimeout) < 1000) {
  fail(
    `connect_timeout=${connectTimeout} is read as MILLISECONDS by the Hoppscotch backend. Remove it or use at least 1000.`,
  );
}

const schema = url.searchParams.get('schema');
if (schema && schema !== 'public') {
  fail(
    'Only the "public" schema is supported, some backend queries do not qualify table names.',
  );
}

if (Buffer.byteLength(DATA_ENCRYPTION_KEY ?? '') !== 32) {
  fail('DATA_ENCRYPTION_KEY must be exactly 32 characters');
}
if (DATA_ENCRYPTION_KEY === EXAMPLE_KEY) {
  console.warn(
    'db-preflight: WARNING: DATA_ENCRYPTION_KEY is the public example value. ' +
      'Set your own before first start. Do NOT change it on a database that already has data.',
  );
}

// Connect exactly as the backend will. Prisma's migration engine negotiates TLS
// differently, so a successful migration alone does not prove the app can connect.
const require = createRequire(import.meta.url);
const { PrismaService } = require('./dist/src/prisma/prisma.service.js');
const prisma = new PrismaService();
try {
  await prisma.onModuleInit();
  await prisma.$queryRawUnsafe('SELECT 1');
} catch (error) {
  fail(
    `${error.message}\nCheck host, port, credentials and firewall. If the server requires TLS, add ?sslmode=require to DATABASE_URL.`,
  );
}
await prisma.onModuleDestroy();
console.log('db-preflight: OK');
