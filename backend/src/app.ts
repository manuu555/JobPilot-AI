import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { db } from './db/database.js';
import { getQueueMode } from './queues/ingestionQueue.js';
import { checkAiServiceHealth } from './services/aiClient.js';
import { storageService } from './services/storageService.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import resumeRoutes from './routes/resumeRoutes.js';
import jobRoutes from './routes/jobRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import interviewRoutes from './routes/interviewRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import extensionRoutes from './routes/extensionRoutes.js';
import integrationRoutes from './routes/integrationRoutes.js';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, true);
        if (
          env.corsOrigins.includes(origin) ||
          origin.startsWith('chrome-extension://') ||
          (!env.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
        ) {
          return cb(null, true);
        }
        return cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  if (!env.isTest) {
    app.use(
      '/api/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: env.isProduction ? 100 : 1000,
        skip: (req) => req.method === 'GET' && req.path === '/me',
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
    app.use(
      '/api',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: env.isProduction ? 1000 : 5000,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'JobPilot AI Backend API',
      frontendUrl: env.appUrl,
      health: '/api/health',
      message: 'Backend is running. Open the frontend UI at http://localhost:5173',
    });
  });

  app.get('/api/health', async (_req, res) => {
    const aiHealth = await checkAiServiceHealth();
    res.json({
      status: 'ok',
      service: 'jobpilot-backend',
      timestamp: new Date().toISOString(),
      modes: {
        database: db.mode,
        queue: getQueueMode(),
        aiService: aiHealth.mode,
        storage: storageService.isS3Configured() ? 's3' : 'local-encrypted',
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', profileRoutes);
  app.use('/api/resume', resumeRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/interviews', interviewRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/extension', extensionRoutes);
  app.use('/api/integrations', integrationRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(errorHandler);
  return app;
}
