// Vercel build step: generates the Postgres client and, for production only,
// updates the Supabase tables and creates the file bucket.
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import {
  BUCKET, DB_SCHEMA, getDirectDatabaseUrl, getRuntimeDatabaseUrl, hasSupabaseStorage, storageRequest,
} from '../src/supabase.js';

// Generating the Postgres client replaces the local SQLite one.
if (!process.env.VERCEL) {
  throw new Error('This script is for Vercel builds. Locally it would break the SQLite version of the site.');
}

const directUrl = getDirectDatabaseUrl();
const missing = [
  !getRuntimeDatabaseUrl() && 'POSTGRES_PRISMA_URL',
  !directUrl && 'POSTGRES_URL_NON_POOLING',
  !hasSupabaseStorage() && 'SUPABASE_URL with SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY',
].filter(Boolean);
if (missing.length) throw new Error(`Connect Supabase to this Vercel project. Missing: ${missing.join(', ')}`);

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const env = { ...process.env, SUPABASE_DIRECT_URL: directUrl };
const prisma = (args, input) => execFileSync(process.execPath, [prismaCli, ...args], {
  cwd: serverDir, env, input, stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'],
});

// schema.prisma (SQLite) stays the single source of truth for the models.
const source = fs.readFileSync(path.join(serverDir, 'prisma/schema.prisma'), 'utf8');
const converted = source
  .replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"')
  .replace(/url\s*=\s*env\("DATABASE_URL"\)/, 'url = env("SUPABASE_DIRECT_URL")');
if (!converted.includes('"postgresql"') || !converted.includes('"SUPABASE_DIRECT_URL"')) {
  throw new Error('Could not convert prisma/schema.prisma to Postgres.');
}
const schemaPath = path.join(serverDir, 'prisma/schema.postgres.prisma');
fs.writeFileSync(schemaPath, converted);

prisma(['generate', '--schema', schemaPath]);

// Previews share the production database, so they must not change it.
if (process.env.VERCEL_ENV !== 'production') {
  console.log('Not a production build: database and storage left unchanged.');
  process.exit(0);
}

// No --accept-data-loss on purpose: a change that would delete data fails the build.
prisma(['db', 'push', '--schema', schemaPath, '--skip-generate']);

// Second layer of protection in case someone exposes this schema later. With
// no policies, RLS blocks the public API roles; the server owns the tables.
prisma(['db', 'execute', '--schema', schemaPath, '--stdin'], `
REVOKE ALL ON SCHEMA "${DB_SCHEMA}" FROM PUBLIC;
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = '${DB_SCHEMA}' LOOP
    EXECUTE format('ALTER TABLE "${DB_SCHEMA}".%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
`);

// Files are public by link, like the photos on the site. Only the server's
// secret key can upload, replace or list them.
const existing = await storageRequest(`/bucket/${BUCKET}`);
if (existing.ok) {
  if (!(await existing.json()).public) throw new Error(`Make the "${BUCKET}" bucket public in Supabase Storage.`);
} else {
  const created = await storageRequest('/bucket', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
  });
  if (!created.ok) {
    throw new Error(`Could not create the storage bucket (${created.status}): ${await created.text()}`);
  }
}
console.log('Supabase is ready.');
