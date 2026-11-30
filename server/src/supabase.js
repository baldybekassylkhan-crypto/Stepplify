// Variable names match the ones Vercel's Supabase integration adds by itself.

// Tables live outside "public" because Supabase's Data API exposes that schema
// to the internet. Don't add this one to "Exposed schemas" in Supabase.
export const DB_SCHEMA = 'stepplify';
export const BUCKET = 'uploads';

// Requests go through the pooler: serverless functions open many connections.
export function getRuntimeDatabaseUrl() {
  if (!process.env.POSTGRES_PRISMA_URL) return null;
  const url = new URL(process.env.POSTGRES_PRISMA_URL);
  url.searchParams.set('schema', DB_SCHEMA);
  // The transaction pooler (port 6543) doesn't support prepared statements.
  if (url.port === '6543') url.searchParams.set('pgbouncer', 'true');
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '5');
  return url.href;
}

// Schema changes need a connection that doesn't use the transaction pooler.
export function getDirectDatabaseUrl() {
  if (!process.env.POSTGRES_URL_NON_POOLING) return null;
  const url = new URL(process.env.POSTGRES_URL_NON_POOLING);
  url.searchParams.set('schema', DB_SCHEMA);
  return url.href;
}

const baseUrl = () => process.env.SUPABASE_URL?.replace(/\/+$/, '');
const secretKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

export const hasSupabaseStorage = () => Boolean(baseUrl() && secretKey());

export const publicFileUrl = (name) => `${baseUrl()}/storage/v1/object/public/${BUCKET}/${name}`;

// Server only: the secret key bypasses every access rule.
export async function storageRequest(path, { headers = {}, ...options } = {}) {
  const key = secretKey();
  return fetch(`${baseUrl()}/storage/v1${path}`, {
    ...options,
    headers: {
      ...headers,
      apikey: key,
      // Only legacy service_role keys are JWTs. New sb_secret_ keys are
      // rejected as Bearer tokens.
      ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    },
  });
}
