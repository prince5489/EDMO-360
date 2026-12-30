import { upgradeCurrency } from '../currency.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { FileRepository } from '../db/fileRepository.js';
import { DEMO_PASSWORD, seedDatabase } from '../services/seed.js';
import { TemplateGenerator } from '../services/textGenerator.js';
import type { CampaignDetailPayload, RegistrationFormContent } from '../types/index.js';

interface TestHarness {
  app: ReturnType<typeof createApp>['app'];
  repo: FileRepository;
  seededCampaignId: string;
  marketingToken: string;
  advisorToken: string;
}

const tempFiles: string[] = [];

async function createTestHarness(options?: { useTempFile?: boolean }): Promise<TestHarness> {
  const filePath = options?.useTempFile
    ? path.join(os.tmpdir(), `edmo360-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
    : null;
  if (filePath) tempFiles.push(filePath);

  const repo = new FileRepository(filePath);
  await repo.init();
  const { app, campaignService } = createApp(repo, new TemplateGenerator());
  const { seededCampaignId } = await seedDatabase(repo, campaignService);

  const mLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'marketing@example.edu', password: DEMO_PASSWORD });
  expect(mLogin.status).toBe(200);

  const aLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'advisor@example.edu', password: DEMO_PASSWORD });
  expect(aLogin.status).toBe(200);

  return {
    app,
    repo,
    seededCampaignId: seededCampaignId!,
    marketingToken: mLogin.body.token,
    advisorToken: aLogin.body.token,
  };
}

async function approvePlanAndGenerateAssets(h: TestHarness): Promise<CampaignDetailPayload> {
  const approvePlanRes = await request(h.app)
    .post(`/api/campaigns/${h.seededCampaignId}/plan/approve`)
    .set('Authorization', `Bearer ${h.marketingToken}`);
  expect(approvePlanRes.status).toBe(200);

  const genRes = await request(h.app)
    .post(`/api/campaigns/${h.seededCampaignId}/assets/generate`)
    .set('Authorization', `Bearer ${h.marketingToken}`);
  expect(genRes.status).toBe(201);
  return genRes.body as CampaignDetailPayload;
}

afterEach(() => {
  while (tempFiles.length > 0) {
    const f = tempFiles.pop()!;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
});

describe('EDMO 360 Campaign Planner API Integration Tests', () => {
  it('converts existing dollar amounts exactly once', () => {
    const old = { brief: { totalBudgetUsd: 4000 }, recommendations: [
      { allocatedBudgetUsd: 1000, illustrativeCprUsd: 28, cprAssumptionNote: '$28 CPR' }
    ] };
    upgradeCurrency(old);
    upgradeCurrency(old);
    expect(old).toEqual({ brief: { totalBudgetInr: 371360 }, recommendations: [
      { allocatedBudgetInr: 92840, illustrativeCprInr: 2599.52, cprAssumptionNote: '₹2,599.52 CPR' }
    ] });
  });

  it('parses INR prompts and allocates the full budget down to the paise', async () => {
    const generator = new TemplateGenerator();
    for (const amount of ['₹1,25,000.75', 'INR 125000.75', '125000.75 rupees']) {
      const draft = await generator.parseNaturalLanguageBrief('MBA webinar with ' + amount + ' budget');
      expect(draft.totalBudgetInr).toBe(125000.75);
    }
    const h = await createTestHarness();
    const res = await request(h.app).get('/api/campaigns/' + h.seededCampaignId)
      .set('Authorization', 'Bearer ' + h.marketingToken).expect(200);
    const rows = await generator.generateRecommendations({ ...res.body.campaign.brief, totalBudgetInr: 125000.75 });
    expect(rows.reduce((sum, row) => sum + Math.round(row.allocatedBudgetInr * 100), 0)).toBe(12500075);
  });

  it('supports local browser login, cookie restore and logout, and rejects wrong passwords', async () => {
    const { app } = await createTestHarness();
    const browser = request.agent(app);
    const email = 'marketing@example.edu';
    await browser.post('/api/auth/login').send({ email, password: 'wrong' }).expect(401);
    const origin = 'http://127.0.0.1:5174';
    await browser.post('/api/auth/login').set('Origin', origin)
      .send({ email, password: DEMO_PASSWORD }).expect('Access-Control-Allow-Origin', origin).expect(200);
    await browser.get('/api/auth/me').expect(200);
    await browser.get('/api/campaigns').expect(200);
    await browser.post('/api/auth/logout').expect(200);
    await browser.get('/api/auth/me').expect(401);
    await browser.get('/api/campaigns').expect(401);
    await browser.post('/api/auth/login').set('Origin', 'http://localhost.example.org')
      .send({ email, password: DEMO_PASSWORD }).expect(403);
  });

  it('blocks stale asset approval after a revised plan is approved', async () => {
    const h = await createTestHarness();
    const { campaign, assets } = await approvePlanAndGenerateAssets(h);
    const url = '/api/campaigns/' + campaign.id;
    const auth = 'Bearer ' + h.marketingToken;
    await request(h.app).patch(url + '/plan').set('Authorization', auth).send({
      channels: campaign.recommendations.map(({ channel, selected, allocatedBudgetInr }, i) =>
        ({ channel, selected: i === 0 ? false : selected, allocatedBudgetInr }))
    }).expect(200);
    await request(h.app).post(url + '/plan/approve').set('Authorization', auth).expect(200);
    await request(h.app).post(url + '/assets/' + assets[0].id + '/approve')
      .set('Authorization', auth).expect(409);
    await request(h.app).post(url + '/assets/generate').set('Authorization', auth).expect(201);
  });

  it('1. Rejects unauthenticated requests to planner APIs with 401', async () => {
    const h = await createTestHarness();
    const res1 = await request(h.app).get('/api/campaigns');
    const res2 = await request(h.app).get(`/api/campaigns/${h.seededCampaignId}`);
    const res3 = await request(h.app).post(`/api/campaigns/${h.seededCampaignId}/launch`).send({ confirmed: true });

    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);
    expect(res3.status).toBe(401);
  });

  it('2. Rejects Admissions Advisor access to planner APIs with 403 (even when called directly)', async () => {
    const h = await createTestHarness();
    const listRes = await request(h.app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${h.advisorToken}`);
    const detailRes = await request(h.app)
      .get(`/api/campaigns/${h.seededCampaignId}`)
      .set('Authorization', `Bearer ${h.advisorToken}`);
    // Spoofed client role header/body must NEVER grant access
    const spoofRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/plan/approve`)
      .set('Authorization', `Bearer ${h.advisorToken}`)
      .set('X-Role', 'marketing')
      .send({ role: 'marketing' });

    expect(listRes.status).toBe(403);
    expect(detailRes.status).toBe(403);
    expect(spoofRes.status).toBe(403);
  });

  it('3. Blocks asset generation until the current marketing plan is approved', async () => {
    const h = await createTestHarness();
    const genRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/generate`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(genRes.status).toBe(409);
    expect(genRes.body.error).toMatch(/approved/i);
  });

  it('4. Blocks approval when Google Search headline exceeds 30 characters', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const googleAsset = detail.assets.find((a) => a.channel === 'google_search')!;
    expect(googleAsset).toBeDefined();

    const longHeadline = 'Connected University Online MBA Live Session Now'; // 48 chars
    expect(longHeadline.length).toBeGreaterThan(30);

    const editRes = await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${googleAsset.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ content: { ...(googleAsset.content as Record<string, string>), headline: longHeadline } });
    expect(editRes.status).toBe(200);

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${googleAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(approveRes.status).toBe(400);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/30-character limit/i);
  });

  it('5. Blocks approval when Google Search description exceeds 90 characters', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const googleAsset = detail.assets.find((a) => a.channel === 'google_search')!;

    const longDesc =
      'Join Connected University for an extremely detailed webinar covering every single aspect of our Online MBA admissions and tuition structure.';
    expect(longDesc.length).toBeGreaterThan(90);

    await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${googleAsset.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ content: { ...(googleAsset.content as Record<string, string>), description: longDesc } });

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${googleAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(approveRes.status).toBe(400);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/90-character limit/i);
  });

  it('6. Blocks approval when copy contains prohibited admission or outcome guarantees', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const landingPage = detail.assets.find((a) => a.type === 'landing_page')!;

    await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${landingPage.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({
        content: {
          ...(landingPage.content as Record<string, string>),
          body: 'Attend this event for guaranteed admission and a guaranteed job with 100% acceptance!',
        },
      });

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${landingPage.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(approveRes.status).toBe(400);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/prohibited_claim/i);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/Learn about the admissions process/i);
  });

  it('7. Blocks approval of a registration form without an explicit email-consent checkbox field', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const formAsset = detail.assets.find((a) => a.type === 'registration_form')!;
    const formContent = formAsset.content as RegistrationFormContent;

    // Remove consent checkbox field, even while mentioning the word "consent" in subtitle text!
    const invalidForm: RegistrationFormContent = {
      ...formContent,
      subtitle: 'We care about consent and privacy.',
      fields: formContent.fields.filter((f) => !f.isConsentField),
    };

    await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${formAsset.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ content: invalidForm });

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${formAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(approveRes.status).toBe(400);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/consent_missing/i);
  });

  it('8. Blocks approval of a registration form whose email-consent checkbox is pre-checked by default', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const formAsset = detail.assets.find((a) => a.type === 'registration_form')!;
    const formContent = structuredClone(formAsset.content as RegistrationFormContent);

    const consentField = formContent.fields.find((f) => f.isConsentField)!;
    consentField.defaultChecked = true;

    await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${formAsset.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ content: formContent });

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${formAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    expect(approveRes.status).toBe(400);
    expect(JSON.stringify(approveRes.body.details)).toMatch(/unchecked by default/i);
  });

  it('9. Blocks launch if any required asset is missing or unapproved', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);

    // Approve all assets EXCEPT the last one
    for (let i = 0; i < detail.assets.length - 1; i++) {
      const res = await request(h.app)
        .post(`/api/campaigns/${h.seededCampaignId}/assets/${detail.assets[i].id}/approve`)
        .set('Authorization', `Bearer ${h.marketingToken}`);
      expect(res.status).toBe(200);
    }

    const launchRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/launch`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ confirmed: true });

    expect(launchRes.status).toBe(409);
    expect(launchRes.body.error).toMatch(/still need human approval/i);
  });

  it('10. Rejects launch without explicit confirmation flag', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    for (const asset of detail.assets) {
      const res = await request(h.app)
        .post(`/api/campaigns/${h.seededCampaignId}/assets/${asset.id}/approve`)
        .set('Authorization', `Bearer ${h.marketingToken}`);
      expect(res.status).toBe(200);
    }

    const noConfirmRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/launch`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ confirmed: false });

    expect(noConfirmRes.status).toBe(400);
    expect(noConfirmRes.body.error).toMatch(/confirmation is required/i);
  });

  it('11. Executes simulated launch with approved plan + all assets + confirmation, records audit, and blocks duplicate launches', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    for (const asset of detail.assets) {
      const res = await request(h.app)
        .post(`/api/campaigns/${h.seededCampaignId}/assets/${asset.id}/approve`)
        .set('Authorization', `Bearer ${h.marketingToken}`);
      expect(res.status).toBe(200);
    }

    const launchRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/launch`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ confirmed: true, idempotencyKey: 'test-launch-key-1' });

    expect(launchRes.status).toBe(201);
    expect(launchRes.body.launch.status).toBe('simulated_live');
    expect(launchRes.body.launch.assetsSnapshot).toHaveLength(detail.assets.length);
    expect(launchRes.body.campaign.status).toBe('launched');

    // Duplicate launch must be blocked with 409
    const dupRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/launch`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ confirmed: true, idempotencyKey: 'test-launch-key-2' });
    expect(dupRes.status).toBe(409);

    // Verify audit history contains plan approval, asset approvals, and simulated launch
    const auditRes = await request(h.app)
      .get(`/api/campaigns/${h.seededCampaignId}/audit`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.logs.map((l: { action: string }) => l.action);
    expect(actions).toContain('plan.approved');
    expect(actions).toContain('asset.approved');
    expect(actions).toContain('launch.simulated');
  });

  it('12. Editing or regenerating an approved asset revokes its approval', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);
    const metaAsset = detail.assets.find((a) => a.channel === 'meta_ads')!;

    const approve1 = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${metaAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    expect(approve1.status).toBe(200);
    expect(approve1.body.assets.find((a: { id: string }) => a.id === metaAsset.id).status).toBe('approved');

    // Edit revokes approval
    const editRes = await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/assets/${metaAsset.id}`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({
        content: {
          ...(metaAsset.content as Record<string, string>),
          headline: 'Updated Online MBA Webinar',
        },
      });
    const afterEdit = editRes.body.assets.find((a: { id: string }) => a.id === metaAsset.id);
    expect(afterEdit.status).toBe('draft');
    expect(afterEdit.approval).toBeNull();
    expect(afterEdit.version).toBe(2);

    // Re-approve, then regenerate -> approval revoked again
    await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${metaAsset.id}/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);

    const regenRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/assets/${metaAsset.id}/regenerate`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    const afterRegen = regenRes.body.assets.find((a: { id: string }) => a.id === metaAsset.id);
    expect(afterRegen.status).toBe('draft');
    expect(afterRegen.approval).toBeNull();
    expect(afterRegen.version).toBe(3);
  });

  it('13. Rejects over-budget plans and handles zero-cost owned channels without dividing by zero', async () => {
    const h = await createTestHarness();
    const detailRes = await request(h.app)
      .get(`/api/campaigns/${h.seededCampaignId}`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    const recs = detailRes.body.campaign.recommendations;

    // Zero-cost channels must have null CPR and 0 estimated paid registrations
    const organic = recs.find((r: { channel: string }) => r.channel === 'organic_social');
    const email = recs.find((r: { channel: string }) => r.channel === 'email_marketing');
    expect(organic.illustrativeCprInr).toBeNull();
    expect(organic.estimatedRegistrations).toBe(0);
    expect(email.illustrativeCprInr).toBeNull();
    expect(email.estimatedRegistrations).toBe(0);

    // Exceed the ₹3,71,360 total budget
    const overBudgetChannels = recs.map((r: { channel: string; category: string; allocatedBudgetInr: number }) => ({
      channel: r.channel,
      selected: true,
      allocatedBudgetInr: r.channel === 'linkedin_ads' ? 350000 : r.allocatedBudgetInr,
    }));
    await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/plan`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ channels: overBudgetChannels });

    const approveRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/plan/approve`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    expect(approveRes.status).toBe(400);
    expect(approveRes.body.error).toMatch(/exceeds total paid budget/i);
  });

  it('14. Invalidates plan approval and marks downstream assets stale when the brief changes', async () => {
    const h = await createTestHarness();
    const detail = await approvePlanAndGenerateAssets(h);

    const updatedBrief = {
      ...detail.campaign.brief,
      eventTitle: 'Updated Online MBA Winter Webinar',
    };
    const patchRes = await request(h.app)
      .patch(`/api/campaigns/${h.seededCampaignId}/brief`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send(updatedBrief);

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.campaign.planApproval).toBeNull();
    expect(patchRes.body.assets.every((a: { isStale: boolean }) => a.isStale)).toBe(true);
    expect(patchRes.body.campaign.lastInvalidationReason).toMatch(/brief/i);
  });

  it('15. Persists campaigns, approvals, and launch snapshots across full server restart', async () => {
    const h = await createTestHarness({ useTempFile: true });
    const filePath = tempFiles[tempFiles.length - 1];

    const detail = await approvePlanAndGenerateAssets(h);
    for (const asset of detail.assets) {
      await request(h.app)
        .post(`/api/campaigns/${h.seededCampaignId}/assets/${asset.id}/approve`)
        .set('Authorization', `Bearer ${h.marketingToken}`);
    }
    const launchRes = await request(h.app)
      .post(`/api/campaigns/${h.seededCampaignId}/launch`)
      .set('Authorization', `Bearer ${h.marketingToken}`)
      .send({ confirmed: true });
    expect(launchRes.status).toBe(201);

    // Simulate a full backend restart using a brand new FileRepository + Express app
    const repo2 = new FileRepository(filePath);
    await repo2.init();
    const { app: app2 } = createApp(repo2, new TemplateGenerator());

    const readback = await request(app2)
      .get(`/api/campaigns/${h.seededCampaignId}`)
      .set('Authorization', `Bearer ${h.marketingToken}`);
    expect(readback.status).toBe(200);
    expect(readback.body.campaign.status).toBe('launched');
    expect(readback.body.launch.status).toBe('simulated_live');
    expect(readback.body.assets.every((a: { status: string }) => a.status === 'approved')).toBe(true);
  });
});
