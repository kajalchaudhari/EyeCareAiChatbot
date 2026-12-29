import express from 'express';
import serverless from 'serverless-http';
import apiRouter from '../../server/routes/api.ts';
import { getStorageMode, initDb } from '../../server/db.ts';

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

app.use(async (_req, _res, next) => {
  try {
    await initDb();
    next();
  } catch (err) {
    next(err);
  }
});

const healthHandler = (_req: express.Request, res: express.Response) => {
  res.json({
    status: 'ok',
    service: 'eyecare-ai',
    mode: 'netlify-function',
    storage: getStorageMode(),
  });
};

app.get('/api/health', healthHandler);
app.get('/.netlify/functions/api/health', healthHandler);
app.get('/health', healthHandler);

// Support both rewritten paths (/api/*, /:splat) and direct function invocation paths
app.use('/api', apiRouter);
app.use('/.netlify/functions/api', apiRouter);
app.use('/', apiRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Netlify API error:', err);
    res.status(500).json({ error: err.message || 'Internal server error.' });
  }
);

export const handler = serverless(app);
