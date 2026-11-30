import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import apiRoutes from './routes/api.js';
import { seedDatabase } from './seed.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Middlewares
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static files for uploaded images
const isRailwayData = process.env.DATABASE_URL && process.env.DATABASE_URL.includes('/data/');
const uploadsPath = isRailwayData ? '/data/uploads' : path.join(__dirname, '../uploads');
app.use('/uploads', express.static(uploadsPath));

// Static files for frontend (Stepplify root).
// HTML/JS/CSS are forced to always revalidate with the server before a
// cached copy is used — this app is under active development and a
// browser silently serving a stale page (still hitting the OLD click
// handlers) has repeatedly looked like "the fix didn't work" when it
// actually just never reached the browser. /uploads above is unaffected
// and keeps normal caching since published images don't change.
const frontendPath = path.join(__dirname, '../../');

// Only these files are public. Never pass the whole project root to
// express.static: it also contains the database, .git and server source.
const PUBLIC_FILES = [
  'index.html', 'catalog.html', 'map.html', '404.html',
  'script.js', 'catalog.js', 'sw.js', 'styles.css', '2gis.png',
];
const sendPublicFile = (fileName) => (req, res) => {
  if (/\.(html|js|css)$/.test(fileName)) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  }
  res.sendFile(fileName, { root: frontendPath });
};
app.get('/', sendPublicFile('index.html'));
for (const fileName of PUBLIC_FILES) {
  app.get(`/${fileName}`, sendPublicFile(fileName));
}
app.use('/assets', express.static(path.join(frontendPath, 'assets')));

// API routes
app.use('/api', apiRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Stepplify Backend API',
    timestamp: new Date().toISOString(),
  });
});

// 404 Fallback handlers
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Маршрут API не найден.' });
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(frontendPath, '404.html'));
});

// Start server and seed database
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`=======================================================`);
  console.log(`🚀 Stepplify Backend Server running on port ${PORT}`);
  console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
  console.log(`📁 File Uploads URL: http://localhost:${PORT}/uploads`);
  console.log(`=======================================================`);

  // Seed sample database entries if table is empty
  await seedDatabase();
  
  try {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    await prisma.user.updateMany({
      where: { email: 'baldybekassylkhan@gmail.com' },
      data: { role: 'admin' }
    });
    console.log('Promoted baldybekassylkhan@gmail.com to admin');
  } catch (err) {}
});
