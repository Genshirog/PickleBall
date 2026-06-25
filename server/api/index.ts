import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serveStatic } from '@hono/node-server/serve-static';
import courts from './routes/courts';
import scoring from './routes/scoring';

export function createApp() {
  const app = new Hono();

  app.use('*', logger());
  app.use('*', cors());

  // API + WS routes
  app.route('/api/courts', courts);
  app.route('/api/courts', scoring);
  app.get('/api/health', (c) => c.json({ ok: true, ts: Date.now() }));

  // Static files — only used in production (npm run build + npm start)
  app.use('/*', serveStatic({ root: './dist/client' }));
  app.get('/*', serveStatic({ path: './dist/client/index.html' }));

  return app;
}