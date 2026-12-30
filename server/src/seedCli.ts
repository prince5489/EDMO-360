import { createRepository } from './db/index.js';
import { AuditService } from './services/auditService.js';
import { CampaignService } from './services/campaignService.js';
import { seedDatabase } from './services/seed.js';
import { createTextGenerator } from './services/textGenerator.js';

async function runSeed() {
  const repo = createRepository();
  await repo.init();
  const generator = createTextGenerator();
  const audit = new AuditService(repo);
  const campaignService = new CampaignService(repo, generator, audit);

  const result = await seedDatabase(repo, campaignService);
  console.log(
    `[EDMO 360] Seed complete (storage=${repo.mode}). Users: ${result.seededUsers
      .map((u) => `${u.email} (${u.role})`)
      .join(', ')}. Example campaign: ${result.seededCampaignId}`
  );
  await repo.close();
}

runSeed().catch((err) => {
  console.error('[EDMO 360] Seed failed:', err);
  process.exit(1);
});
