import { isVercel } from './config.js';
import pkg from '@prisma/client';
import { getRuntimeDatabaseUrl } from './supabase.js';
const { PrismaClient } = pkg;

// On Vercel: Supabase Postgres (scripts/setup-supabase.mjs generates a
// Postgres client during the build).
// Everywhere else: the local SQLite file from DATABASE_URL, works offline.
const cloudUrl = getRuntimeDatabaseUrl();
if (isVercel && !cloudUrl) {
  throw new Error('POSTGRES_PRISMA_URL is required on Vercel: its disk is not persistent.');
}

const prisma = cloudUrl ? new PrismaClient({ datasourceUrl: cloudUrl }) : new PrismaClient();

export default prisma;
