import express from 'express';
import serverless from 'serverless-http';
import apiRouter from '../../server/routes/api.ts';
import { getDb } from '../../server/db.ts';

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

const healthHandler = (_req: express.Request, res: express.Response) => {
  res.json({ status: 'ok', service: 'eyecare-ai', mode: 'netlify-function' });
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

// Warm store on cold start (automatically uses /tmp or memory on read-only FS)
getDb();

export const handler = serverless(app);
