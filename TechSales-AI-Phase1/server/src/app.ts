import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import type { DbWrapper } from './db/database.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createEnquiriesRouter } from './routes/enquiries.js';
import { createFollowUpsRouter } from './routes/followups.js';
import { createProductsRouter } from './routes/products.js';
import { createSettingsRouter } from './routes/settings.js';
import { createSimulatorRouter } from './routes/simulator.js';
import { createWebhooksRouter } from './routes/webhooks.js';

export function createApp(initialDb: DbWrapper, config: AppConfig) {
  let currentDb = initialDb;

  const dbProxy = new Proxy({} as DbWrapper, {
    get(_target, prop) {
      const value = currentDb[prop as keyof DbWrapper];
      if (typeof value === 'function') {
        return value.bind(currentDb);
      }
      return value;
    },
  });

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: ['http://127.0.0.1:5173', 'http://localhost:5173', `http://127.0.0.1:${config.port}`, `http://localhost:${config.port}`],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const requireAuth = createAuthMiddleware(dbProxy, config.jwtSecret);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, product: 'TechSales AI', phase: 1 });
  });

  app.use('/api/auth', createAuthRouter(dbProxy, config.jwtSecret, requireAuth));
  app.use('/api/webhooks', createWebhooksRouter(dbProxy));
  app.use('/api/dashboard', requireAuth, createDashboardRouter(dbProxy));
  app.use('/api/enquiries', requireAuth, createEnquiriesRouter(dbProxy));
  app.use('/api/products', requireAuth, createProductsRouter(dbProxy));
  app.use('/api/followups', requireAuth, createFollowUpsRouter(dbProxy));
  app.use('/api', requireAuth, createSimulatorRouter(dbProxy));
  app.use(
    '/api/settings',
    requireAuth,
    createSettingsRouter(
      () => currentDb,
      (newDb) => {
        currentDb.close();
        currentDb = newDb;
      }
    )
  );

  // Serve built frontend in production / standalone mode
  const clientDist = path.resolve(process.cwd(), '../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[TechSales AI Error]', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return {
    app,
    getDb: () => currentDb,
  };
}
