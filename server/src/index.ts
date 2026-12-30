import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { createRepository } from './db/index.js';
import { seedDatabase } from './services/seed.js';
import { createTextGenerator } from './services/textGenerator.js';

async function bootstrap() {
  const repo = createRepository();
  await repo.init();

  const generator = createTextGenerator();
  const { app, campaignService } = createApp(repo, generator);
  const { seededCampaignId } = await seedDatabase(repo, campaignService);

  // A root build can run as one app. Standalone API deployments have no client bundle.
  const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  const index = clientDir + 'index.html';
  if (existsSync(index)) {
    app.use(express.static(clientDir));
    app.get(['/', '/login', '/campaigns/:id', '/access-denied'], (_req, res) => res.sendFile(index));
  }

  app.listen(env.port, () => {
    console.log(
      `[EDMO 360] API running on http://localhost:${env.port} | storage=${repo.mode} | generator=${generator.providerName} | seededCampaign=${seededCampaignId ?? 'none'}`
    );
  });

  const shutdown = async () => {
    await repo.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[EDMO 360] Failed to start server:', err);
  process.exit(1);
});
