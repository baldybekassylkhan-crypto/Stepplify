// Creates missing tables in the Turso database. Never drops or changes data.
// `prisma db push` can't connect to Turso, so the SQL comes from `migrate diff`.
import 'dotenv/config';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { createClient } from '@libsql/client';

const url = process.env.TURSO_DATABASE_URL;
if (!url) throw new Error('TURSO_DATABASE_URL is not set.');

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const sql = execFileSync(process.execPath, [
  prismaCli, 'migrate', 'diff', '--from-empty',
  '--to-schema-datamodel', path.join(serverDir, 'prisma/schema.prisma'), '--script',
], { encoding: 'utf8', cwd: serverDir });

const safeSql = sql
  .replace(/CREATE TABLE "/g, 'CREATE TABLE IF NOT EXISTS "')
  .replace(/CREATE UNIQUE INDEX "/g, 'CREATE UNIQUE INDEX IF NOT EXISTS "')
  .replace(/CREATE INDEX "/g, 'CREATE INDEX IF NOT EXISTS "');

const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
await db.executeMultiple(safeSql);

// IF NOT EXISTS skips existing tables, so fail loudly if one has gone stale
// instead of deploying code that expects columns the database doesn't have.
const missing = [];
let tables = 0;
for (const [, table, body] of sql.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)) {
  tables += 1;
  const { rows } = await db.execute(`PRAGMA table_info("${table}")`);
  const existing = new Set(rows.map((row) => row.name));
  for (const [, column] of body.matchAll(/^\s+"(\w+)" /gm)) {
    if (!existing.has(column)) missing.push(`${table}.${column}`);
  }
}
db.close();
if (!tables) throw new Error('Prisma generated no tables, so the schema could not be checked.');
if (missing.length) throw new Error(`Add these columns to Turso before deploying: ${missing.join(', ')}`);
console.log(`Turso schema is ready (${tables} tables).`);
