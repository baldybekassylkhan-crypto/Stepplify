import './config.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

import apiRoutes from './routes/api.js';
import { serveFile } from './storage.js';
import { PUBLIC_FILES } from './publicFiles.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendPath = path.join(__dirname, '../../');

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.get('/uploads/*', async (req, res, next) => {
  try {
    if (!(await serveFile(res, req.params[0], { immutable: true }))) next();
  } catch (err) {
    next(err);
  }
});

// Only allowlisted files are public. Never pass the whole project root to
// express.static: it also contains the database, .git and server source.
// HTML/JS/CSS always revalidate so a stale cached page can't hide an update.
// On Vercel these files are served by its CDN (see scripts/build-static.mjs).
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

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Stepplify Backend API',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', apiRoutes);

app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Маршрут API не найден.' });
});

app.use((req, res) => {
  res.status(404).sendFile('404.html', { root: frontendPath }, (err) => {
    if (err && !res.headersSent) res.status(404).type('text').send('Not found');
  });
});

// Express only treats a handler with four arguments as an error handler.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.name === 'MulterError' || err.isUploadError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Файл слишком большой (максимум 5 МБ).' : err.message;
    return res.status(400).json({ error: message });
  }
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('Unhandled error:', err);
  return res.status(status).json({ error: status === 500 ? 'Внутренняя ошибка сервера' : 'Некорректный запрос' });
});

export default app;
