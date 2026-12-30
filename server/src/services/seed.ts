import { Repository } from '../db/repository.js';
import { PublicUser, UserRecord } from '../types/index.js';
import { CampaignService } from './campaignService.js';
import { hashPassword } from './password.js';

export const DEMO_PASSWORD = 'Password123!';

export const DEMO_USERS = {
  marketing: {
    id: 'usr_marketing_demo',
    email: 'marketing@example.edu',
    name: 'Maya Patel',
    role: 'marketing' as const,
    title: 'Director of Enrollment Marketing',
  },
  advisor: {
    id: 'usr_advisor_demo',
    email: 'advisor@example.edu',
    name: 'Daniel Brooks',
    role: 'advisor' as const,
    title: 'Admissions Advisor',
  },
};

export async function seedDatabase(
  repo: Repository,
  campaignService: CampaignService
): Promise<{ seededUsers: PublicUser[]; seededCampaignId: string | null }> {
  const now = new Date().toISOString();

  const marketingUser: UserRecord = {
    ...DEMO_USERS.marketing,
    passwordHash: hashPassword(DEMO_PASSWORD),
    createdAt: now,
  };
  const advisorUser: UserRecord = {
    ...DEMO_USERS.advisor,
    passwordHash: hashPassword(DEMO_PASSWORD),
    createdAt: now,
  };

  await repo.upsertUser(marketingUser);
  await repo.upsertUser(advisorUser);

  const existingCampaigns = await repo.listCampaigns();
  let seededCampaignId: string | null = existingCampaigns[0]?.id ?? null;

  if (existingCampaigns.length === 0) {
    const detail = await campaignService.createCampaign(
      {
        institution: 'Connected University',
        eventType: 'webinar',
        program: 'Online MBA',
        eventTitle: 'Online MBA Live Information Webinar',
        eventDateTime: '2027-01-14T18:00',
        timezone: 'America/New_York',
        targetAudience: 'Working professionals seeking flexible graduate business education',
        registrationGoal: 200,
        totalBudgetInr: 371360,
      },
      DEMO_USERS.marketing
    );
    // Pre-generate initial recommendations so reviewers can inspect step 2 immediately
    await campaignService.generateRecommendations(detail.campaign.id, DEMO_USERS.marketing);
    seededCampaignId = detail.campaign.id;
  }

  return {
    seededUsers: [DEMO_USERS.marketing, DEMO_USERS.advisor],
    seededCampaignId,
  };
}
