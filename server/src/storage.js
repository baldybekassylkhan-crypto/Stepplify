import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isVercel } from './config.js';

// Uploaded images and podcasts. Names are relative, e.g. "article-1.webp" or
// "podcasts/article_1.mp3", and are always exposed as /uploads/<name>.
// With BLOB_READ_WRITE_TOKEN they live in Vercel Blob, otherwise on disk.
const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isRailwayData = process.env.DATABASE_URL && process.env.DATABASE_URL.includes('/data/');
const uploadsDir = path.resolve(isRailwayData ? '/data/uploads' : path.join(__dirname, '../uploads'));

if (!useBlob && !isVercel) fs.mkdirSync(path.join(uploadsDir, 'podcasts'), { recursive: true });

const SAFE_NAME = /^(podcasts\/)?[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/;
const assertSafe = (name) => {
  if (!SAFE_NAME.test(name)) throw new Error('Unsafe file name');
};
const localPath = (name) => path.join(uploadsDir, name);
const blobPath = (name) => `uploads/${name}`;

// Names are never reused, so a resolved Blob URL stays valid.
const blobUrls = new Map();
async function findBlobUrl(name) {
  if (blobUrls.has(name)) return blobUrls.get(name);
  const { head, BlobNotFoundError } = await import('@vercel/blob');
  try {
    const { url } = await head(blobPath(name));
    blobUrls.set(name, url);
    return url;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return null;
    throw err;
  }
}

export async function saveFile(name, buffer, contentType) {
  assertSafe(name);
  if (useBlob) {
    const { put } = await import('@vercel/blob');
    const { url } = await put(blobPath(name), buffer, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
    });
    blobUrls.set(name, url);
    return;
  }
  if (isVercel) throw new Error('BLOB_READ_WRITE_TOKEN is required on Vercel: its disk is not persistent.');
  await fs.promises.writeFile(localPath(name), buffer);
}

export async function fileExists(name) {
  assertSafe(name);
  return useBlob ? Boolean(await findBlobUrl(name)) : fs.existsSync(localPath(name));
}

export async function readFile(name) {
  assertSafe(name);
  if (!useBlob) return fs.existsSync(localPath(name)) ? fs.promises.readFile(localPath(name)) : null;
  const url = await findBlobUrl(name);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Blob download failed with status ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// Responds with the file (or a redirect to it). Returns false if it is missing.
// Redirecting keeps large podcasts under Vercel's 4.5 MB response limit.
// Pass immutable only when the request URL itself always means the same file.
export async function serveFile(res, name, { immutable = false } = {}) {
  if (!SAFE_NAME.test(name)) return false;
  if (useBlob) {
    const url = await findBlobUrl(name);
    if (!url) return false;
    if (immutable) res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000');
    res.redirect(302, url);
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
