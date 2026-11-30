import { isVercel } from './config.js';
import pkg from '@prisma/client';
const { PrismaClient } = pkg;

// TURSO_DATABASE_URL set   -> hosted Turso database (SQLite-compatible).
// TURSO_DATABASE_URL unset -> local SQLite file from DATABASE_URL, works offline.
async function createClient() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    if (isVercel) throw new Error('TURSO_DATABASE_URL is required on Vercel: its disk is not persistent.');
    return new PrismaClient();
  }
  const { PrismaLibSQL } = await import('@prisma/adapter-libsql');
  return new PrismaClient({
    adapter: new PrismaLibSQL({ url, authToken: process.env.TURSO_AUTH_TOKEN }),
  });
}

const prisma = await createClient();

export default prisma;
