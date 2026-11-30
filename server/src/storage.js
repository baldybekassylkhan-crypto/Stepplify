import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isVercel } from './config.js';
import { BUCKET, hasSupabaseStorage, publicFileUrl, storageRequest } from './supabase.js';

// Uploaded images and podcasts. Names are relative, e.g. "article-1.webp" or
// "podcasts/article_1.mp3", and are always exposed as /uploads/<name>.
// With Supabase configured they live in its Storage, otherwise on disk.
const useCloud = hasSupabaseStorage();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isRailwayData = process.env.DATABASE_URL && process.env.DATABASE_URL.includes('/data/');
const uploadsDir = path.resolve(isRailwayData ? '/data/uploads' : path.join(__dirname, '../uploads'));

if (!useCloud && !isVercel) fs.mkdirSync(path.join(uploadsDir, 'podcasts'), { recursive: true });

const SAFE_NAME = /^(podcasts\/)?[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/;
const assertSafe = (name) => {
  if (!SAFE_NAME.test(name)) throw new Error('Unsafe file name');
};
const localPath = (name) => path.join(uploadsDir, name);

// Files are never deleted, so one that was found once doesn't need rechecking.
const knownCloudFiles = new Set();

export async function saveFile(name, buffer, contentType) {
  assertSafe(name);
  if (useCloud) {
    const res = await storageRequest(`/object/${BUCKET}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
      body: buffer,
    });
    if (!res.ok) throw new Error(`Supabase upload failed (${res.status}): ${await res.text()}`);
    knownCloudFiles.add(name);
    return;
  }
  if (isVercel) throw new Error('Supabase Storage is required on Vercel: its disk is not persistent.');
  await fs.promises.writeFile(localPath(name), buffer);
}

export async function fileExists(name) {
  assertSafe(name);
  if (!useCloud) return fs.existsSync(localPath(name));
  if (knownCloudFiles.has(name)) return true;
  const res = await fetch(publicFileUrl(name), { method: 'HEAD' });
  if (res.ok) {
    knownCloudFiles.add(name);
    return true;
  }
  // Supabase answers 400 as well as 404 for a missing file.
  if (res.status === 400 || res.status === 404) return false;
  throw new Error(`Supabase file check failed (${res.status})`);
}

export async function readFile(name) {
  assertSafe(name);
  if (!useCloud) return fs.existsSync(localPath(name)) ? fs.promises.readFile(localPath(name)) : null;
  const res = await fetch(publicFileUrl(name));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Supabase download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// Responds with the file (or a redirect to it). Returns false if it is missing.
// Redirecting keeps large podcasts under Vercel's 4.5 MB response limit.
// Pass immutable only when the request URL itself always means the same file.
export async function serveFile(res, name, { immutable = false } = {}) {
  if (!SAFE_NAME.test(name)) return false;
  if (useCloud) {
    if (!(await fileExists(name))) return false;
    if (immutable) res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000');
    res.redirect(302, publicFileUrl(name));
    return true;
  }
  if (!fs.existsSync(localPath(name))) return false;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(name, { root: uploadsDir });
  return true;
}

// The extension comes from this list, never from the client's file name, so
// an HTML or SVG file cannot be stored and then opened as a page on our domain.
const IMAGE_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};
export const isAllowedImage = (mimetype) => Object.hasOwn(IMAGE_EXTENSIONS, mimetype);

export async function saveImageUpload(file) {
  const name = `article-${Date.now()}-${Math.round(Math.random() * 1e9)}.${IMAGE_EXTENSIONS[file.mimetype]}`;
  await saveFile(name, file.buffer, file.mimetype);
  return `/uploads/${name}`;
}
