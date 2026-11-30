import app from './app.js';
import { seedDatabase } from './seed.js';
import { startTelegramPolling } from './controllers/supportController.js';

// Entry point for a normal, long-running server (local, Docker, Railway).
// Vercel uses api/index.mjs instead.
const PORT = process.env.PORT || 5000;

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`=======================================================`);
  console.log(`🚀 Stepplify Backend Server running on port ${PORT}`);
  console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
  console.log(`📁 File Uploads URL: http://localhost:${PORT}/uploads`);
  console.log(`=======================================================`);

  if (process.env.SEED_DEMO_DATA === 'true') await seedDatabase();
  startTelegramPolling();
});
