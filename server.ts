import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import apiRouter from './server/routes/api.ts';
import { getStorageMode, initDb } from './server/db.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ROOT_DIR = typeof import.meta.dirname === 'string' ? import.meta.dirname : process.cwd();

async function startServer() {
  // Initialize PostgreSQL (when DATABASE_URL is set) or demo JSON fallback store
  await initDb();

  const app = express();
  app.set('trust proxy', true);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'eyecare-ai',
      storage: getStorageMode(),
    });
  });

  app.use('/api', apiRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(
    (
      err: Error,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        console.error('API error:', err);
        res.status(500).json({ error: err.message || 'Internal server error.' });
        return;
      }
      next(err);
    }
  );

  const distDir = fs.existsSync(path.resolve(ROOT_DIR, 'dist'))
    ? path.resolve(ROOT_DIR, 'dist')
    : path.resolve(process.cwd(), 'dist');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    console.error(`Production dist directory not found at ${distDir}`);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EyeCare AI server running at http://localhost:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EyeCare AI server:', err);
  process.exit(1);
});
