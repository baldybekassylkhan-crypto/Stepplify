// Copies only the public site files into dist/ for Vercel's CDN.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PUBLIC_FILES } from '../src/publicFiles.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist);
for (const file of PUBLIC_FILES) fs.copyFileSync(path.join(root, file), path.join(dist, file));
fs.cpSync(path.join(root, 'assets'), path.join(dist, 'assets'), { recursive: true });
console.log(`Copied ${PUBLIC_FILES.length} files and assets/ to dist/`);
