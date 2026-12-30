import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { Repository } from './db/repository.js';
import { createRequireAuth, requireRole } from './middleware/auth.js';
import { errorHandler, HttpError } from './middleware/errorHandler.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createCampaignRoutes } from './routes/campaignRoutes.js';
import { createConfigRoutes } from './routes/configRoutes.js';
import { AuditService } from './services/auditService.js';
import { AuthService } from './services/authService.js';
import { CampaignService } from './services/campaignService.js';
import { createTextGenerator, TextGenerator } from './services/textGenerator.js';

export interface AppContext {
  app: express.Express;
  authService: AuthService;
  campaignService: CampaignService;
  auditService: AuditService;
}

export function createApp(repo: Repository, generator: TextGenerator = createTextGenerator()): AppContext {
  const app = express();
  const authService = new AuthService(repo);
  const auditService = new AuditService(repo);
  const campaignService = new CampaignService(repo, generator, auditService);
  const requireAuth = createRequireAuth(authService);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server / curl / Supertest requests with no Origin header
        if (!origin) return callback(null, true);
        if (env.clientOrigins.includes(origin)) return callback(null, true);
        // Local Vite dev/preview may use a different port or loopback address.
        if (env.nodeEnv !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) {
          return callback(null, true);
        }
        return callback(new HttpError(403, 'CORS origin not allowed'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Health endpoint for Render/monitoring (never reveals secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'edmo-360-api',
      storage: repo.mode,
      generator: generator.providerName,
    });
  });

  // Public auth endpoints (login/logout/me)
  app.use('/api/auth', createAuthRoutes(authService));

  // Protected planner endpoints — strictly enforce authentication + marketing role
  app.use('/api/config', requireAuth, requireRole(['marketing']), createConfigRoutes());
  app.use(
    '/api/campaigns',
    requireAuth,
    requireRole(['marketing']),
    createCampaignRoutes(campaignService)
  );

  // Unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);

  return { app, authService, campaignService, auditService };
}
