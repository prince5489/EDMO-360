import { formatInr } from '../currency.js';
import crypto from 'node:crypto';
import { CHANNEL_CONFIGS, ChannelKey } from '../config/channelConfig.js';
import { DuplicateKeyError, Repository } from '../db/repository.js';
import { HttpError } from '../middleware/errorHandler.js';
import {
  AssetRecord,
  CampaignRecord,
  CampaignStatus,
  CampaignSummaryStats,
  ChannelRecommendation,
  EventBrief,
  LaunchRecord,
  PublicUser,
  RegistrationFormContent,
  ValidationIssue,
} from '../types/index.js';
import { AuditService } from './auditService.js';
import { TextGenerator } from './textGenerator.js';
import {
  computeEstimatedRegistrations,
  computeSummaryStats,
  isRegistrationFormContent,
  planUpdateSchema,
  validateAsset,
  validateBrief,
  validatePlanForApproval,
} from './validationService.js';

export interface CampaignDetailPayload {
  campaign: CampaignRecord;
  assets: AssetRecord[];
  launch: LaunchRecord | null;
  summary: CampaignSummaryStats;
  launchReadiness: LaunchReadiness;
}

export interface LaunchReadiness {
  canLaunch: boolean;
  blockers: string[];
  missingAssets: string[];
  unapprovedAssets: Array<{ assetId: string; title: string; status: string }>;
  validationIssues: Array<{ assetId: string; title: string; issues: ValidationIssue[] }>;
}

/**
 * Core backend state machine enforcing every transition, approval gate,
 * invalidation rule, server-side validation check, and idempotent simulated launch.
 */
export class CampaignService {
  constructor(
    private readonly repo: Repository,
    private readonly generator: TextGenerator,
    private readonly audit: AuditService
  ) {}

  private async getCampaignOrThrow(campaignId: string): Promise<CampaignRecord> {
    if (!campaignId || typeof campaignId !== 'string' || campaignId.length > 100) {
      throw new HttpError(400, 'Invalid campaign identifier.');
    }
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) {
      throw new HttpError(404, 'Campaign not found.');
    }
    return campaign;
  }

  private assertNotLaunched(campaign: CampaignRecord): void {
    if (campaign.status === 'launched') {
      throw new HttpError(
        409,
        'This campaign has already been launched (simulated). Launched campaigns are locked to preserve the audit snapshot.'
      );
    }
  }

  /**
   * Computes launch readiness by strictly revalidating the current plan and EVERY required asset.
   */
  evaluateLaunchReadiness(
    campaign: CampaignRecord,
    assets: AssetRecord[],
    launch: LaunchRecord | null
  ): LaunchReadiness {
    const blockers: string[] = [];
    const missingAssets: string[] = [];
    const unapprovedAssets: LaunchReadiness['unapprovedAssets'] = [];
    const validationIssues: LaunchReadiness['validationIssues'] = [];

    if (launch) {
      return {
        canLaunch: false,
        blockers: ['Campaign has already been launched.'],
        missingAssets: [],
        unapprovedAssets: [],
        validationIssues: [],
      };
    }

    if (!campaign.planApproval) {
      blockers.push('Marketing plan has not been approved for the current brief/selection.');
    }

    const planErrors = validatePlanForApproval(campaign.brief, campaign.recommendations);
    if (planErrors.length > 0) {
      blockers.push(...planErrors.map((e) => e.message));
    }

    const selectedChannels = campaign.recommendations.filter((r) => r.selected);
    const currentAssets = assets.filter((a) => !a.isStale && a.planVersion === campaign.planVersion);

    if (selectedChannels.length === 0) {
      blockers.push('No marketing channels are selected.');
    }

    const requiredSpecs: Array<{ key: string; label: string; asset?: AssetRecord }> = [];
    for (const ch of selectedChannels) {
      const found = currentAssets.find((a) => a.type === 'ad_copy' && a.channel === ch.channel);
      requiredSpecs.push({
        key: `ad_copy:${ch.channel}`,
        label: `${ch.channelName} Ad Copy`,
        asset: found,
      });
    }
    requiredSpecs.push({
      key: 'landing_page',
      label: 'Landing Page Draft',
      asset: currentAssets.find((a) => a.type === 'landing_page'),
    });
    requiredSpecs.push({
      key: 'registration_form',
      label: 'Registration Form Draft',
      asset: currentAssets.find((a) => a.type === 'registration_form'),
    });

    for (const spec of requiredSpecs) {
      if (!spec.asset) {
        missingAssets.push(spec.label);
        continue;
      }
      const issues = validateAsset(spec.asset);
      if (issues.length > 0) {
        validationIssues.push({
          assetId: spec.asset.id,
          title: spec.asset.title,
          issues,
        });
      }
      if (spec.asset.status !== 'approved' || !spec.asset.approval) {
        unapprovedAssets.push({
          assetId: spec.asset.id,
          title: spec.asset.title,
          status: spec.asset.status,
        });
      }
    }

    if (missingAssets.length > 0) {
      blockers.push(`Missing required asset(s): ${missingAssets.join(', ')}.`);
    }
    if (validationIssues.length > 0) {
      blockers.push(
        `${validationIssues.length} asset(s) currently fail server-side validation checks.`
      );
    }
    if (unapprovedAssets.length > 0) {
      blockers.push(
        `${unapprovedAssets.length} required asset(s) still need human approval: ${unapprovedAssets
          .map((a) => a.title)
          .join(', ')}.`
      );
    }

    return {
      canLaunch: blockers.length === 0,
      blockers,
      missingAssets,
      unapprovedAssets,
      validationIssues,
    };
  }

  private deriveStatus(
    campaign: CampaignRecord,
    assets: AssetRecord[],
    launch: LaunchRecord | null
  ): CampaignStatus {
    if (launch) return 'launched';
    if (campaign.recommendations.length === 0) return 'draft';
    if (!campaign.planApproval) return 'recommended';
    const currentAssets = assets.filter((a) => !a.isStale && a.planVersion === campaign.planVersion);
    if (currentAssets.length === 0) return 'plan_approved';
    const readiness = this.evaluateLaunchReadiness(campaign, assets, launch);
    return readiness.canLaunch ? 'ready_to_launch' : 'assets_in_review';
  }

  private async buildDetail(campaign: CampaignRecord): Promise<CampaignDetailPayload> {
    const [assets, launch] = await Promise.all([
      this.repo.listAssetsByCampaign(campaign.id),
      this.repo.findLaunchByCampaign(campaign.id),
    ]);
    // Re-evaluate live validation issues on read so status is never stale
    const checkedAssets = assets.map((asset) => {
      const validationErrors = validateAsset(asset);
      return { ...asset, validationErrors };
    });
    const summary = computeSummaryStats(campaign.brief, campaign.recommendations, checkedAssets);
    const launchReadiness = this.evaluateLaunchReadiness(campaign, checkedAssets, launch);
    return {
      campaign,
      assets: checkedAssets,
      launch,
      summary,
      launchReadiness,
    };
  }

  /**
   * Revokes plan approval and marks downstream assets stale when the brief or
   * selected plan changes after approval.
   */
  private async invalidateApprovalAndAssets(
    campaign: CampaignRecord,
    actor: PublicUser,
    reason: string
  ): Promise<void> {
    const hadApproval = Boolean(campaign.planApproval);
    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    const nonStaleAssets = assets.filter((a) => !a.isStale);

    if (hadApproval || nonStaleAssets.length > 0) {
      const prevVersion = campaign.planVersion;
      campaign.planApproval = null;
      campaign.lastInvalidationReason = reason;
      campaign.planVersion += 1;
      campaign.assetsGeneratedForPlanVersion = null;

      const now = new Date().toISOString();
      for (const asset of nonStaleAssets) {
        asset.isStale = true;
        asset.status = 'needs_changes';
        asset.approval = null;
        asset.validationErrors = validateAsset(asset);
        asset.updatedAt = now;
        await this.repo.updateAsset(asset);
      }

      if (hadApproval) {
        await this.audit.log({
          campaignId: campaign.id,
          actor,
          action: 'plan.invalidated',
          entityType: 'plan',
          entityId: campaign.id,
          version: campaign.planVersion,
          summary: `Plan approval (v${prevVersion}) invalidated: ${reason}. ${nonStaleAssets.length} downstream asset(s) marked stale.`,
          beforeState: { planVersion: prevVersion, approved: true },
          afterState: { planVersion: campaign.planVersion, approved: false, staleAssets: nonStaleAssets.length },
        });
      }
    }
  }

  async listCampaigns(): Promise<
    Array<{
      campaign: CampaignRecord;
      summary: CampaignSummaryStats;
      launchStatus: LaunchRecord['status'] | null;
    }>
  > {
    const campaigns = await this.repo.listCampaigns();
    const results = [];
    for (const campaign of campaigns) {
      const [assets, launch] = await Promise.all([
        this.repo.listAssetsByCampaign(campaign.id),
        this.repo.findLaunchByCampaign(campaign.id),
      ]);
      const summary = computeSummaryStats(campaign.brief, campaign.recommendations, assets);
      results.push({
        campaign,
        summary,
        launchStatus: launch?.status ?? null,
      });
    }
    return results;
  }

  async getCampaignDetail(campaignId: string): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    return this.buildDetail(campaign);
  }

  async createCampaign(input: unknown, actor: PublicUser): Promise<CampaignDetailPayload> {
    const validated = validateBrief(input);
    if (!validated.success || !validated.data) {
      throw new HttpError(400, 'Please correct the highlighted brief fields.', validated.errors);
    }

    const now = new Date().toISOString();
    const campaign: CampaignRecord = {
      id: `cmp_${crypto.randomUUID().slice(0, 8)}`,
      brief: validated.data,
      briefVersion: 1,
      status: 'draft',
      recommendations: [],
      planVersion: 1,
      planApproval: null,
      assetsGeneratedForPlanVersion: null,
      lastInvalidationReason: null,
      createdById: actor.id,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    };

    await this.repo.createCampaign(campaign);
    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'campaign.created',
      entityType: 'campaign',
      entityId: campaign.id,
      version: 1,
      summary: `Created campaign "${campaign.brief.eventTitle}" for ${campaign.brief.program} (goal: ${campaign.brief.registrationGoal}, budget: ${formatInr(campaign.brief.totalBudgetInr)}).`,
      afterState: { brief: campaign.brief, status: campaign.status },
    });

    return this.buildDetail(campaign);
  }

  async updateBrief(
    campaignId: string,
    input: unknown,
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    const validated = validateBrief(input);
    if (!validated.success || !validated.data) {
      throw new HttpError(400, 'Please correct the highlighted brief fields.', validated.errors);
    }

    const previousBrief = campaign.brief;
    const changed = JSON.stringify(previousBrief) !== JSON.stringify(validated.data);
    campaign.brief = validated.data;
    campaign.updatedAt = new Date().toISOString();

    if (changed) {
      campaign.briefVersion += 1;
      await this.invalidateApprovalAndAssets(
        campaign,
        actor,
        'Event brief was modified after approval'
      );
      // Recalculate estimates safely if recommendations exist
      campaign.recommendations = campaign.recommendations.map((rec) => ({
        ...rec,
        estimatedRegistrations: computeEstimatedRegistrations(rec.channel, rec.allocatedBudgetInr),
      }));
    }

    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, assets, null);
    await this.repo.updateCampaign(campaign);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'brief.updated',
      entityType: 'brief',
      entityId: campaign.id,
      version: campaign.briefVersion,
      summary: `Updated event brief (v${campaign.briefVersion}) for "${campaign.brief.eventTitle}".`,
      beforeState: { brief: previousBrief },
      afterState: { brief: campaign.brief },
    });

    return this.buildDetail(campaign);
  }

  async generateRecommendations(
    campaignId: string,
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    const briefCheck = validateBrief(campaign.brief);
    if (!briefCheck.success) {
      throw new HttpError(
        400,
        'Event brief must be valid before generating recommendations.',
        briefCheck.errors
      );
    }

    await this.invalidateApprovalAndAssets(
      campaign,
      actor,
      'Channel recommendations were regenerated'
    );

    const recommendations = await this.generator.generateRecommendations(campaign.brief);
    campaign.recommendations = recommendations;
    campaign.updatedAt = new Date().toISOString();

    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, assets, null);
    await this.repo.updateCampaign(campaign);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'recommendations.generated',
      entityType: 'plan',
      entityId: campaign.id,
      version: campaign.planVersion,
      summary: `Generated ${recommendations.length} channel recommendations using ${this.generator.providerName} generator.`,
      afterState: {
        channels: recommendations.map((r) => ({
          channel: r.channel,
          budget: r.allocatedBudgetInr,
          estimatedRegistrations: r.estimatedRegistrations,
        })),
      },
    });

    return this.buildDetail(campaign);
  }

  async updatePlan(
    campaignId: string,
    input: unknown,
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    if (campaign.recommendations.length === 0) {
      throw new HttpError(409, 'Generate channel recommendations before updating the plan.');
    }

    const parsed = planUpdateSchema.safeParse(input);
    if (!parsed.success) {
      throw new HttpError(
        400,
        'Invalid channel plan selection or budget values.',
        parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'plan',
          rule: 'required' as const,
          message: i.message,
        }))
      );
    }

    const updateMap = new Map(parsed.data.channels.map((c) => [c.channel, c]));
    let meaningfulChange = false;

    const updatedRecommendations: ChannelRecommendation[] = campaign.recommendations.map((rec) => {
      const incoming = updateMap.get(rec.channel);
      if (!incoming) return rec;
      const cleanBudget =
        rec.category === 'owned'
          ? 0
          : Math.round(Number(incoming.allocatedBudgetInr) * 100) / 100;

      if (rec.category === 'owned' && incoming.allocatedBudgetInr > 0) {
        throw new HttpError(
          400,
          `${rec.channelName} is an owned zero-cost channel and cannot carry a paid media budget.`
        );
      }

      if (rec.selected !== incoming.selected || rec.allocatedBudgetInr !== cleanBudget) {
        meaningfulChange = true;
      }

      return {
        ...rec,
        selected: incoming.selected,
        allocatedBudgetInr: cleanBudget,
        estimatedRegistrations: computeEstimatedRegistrations(rec.channel, cleanBudget),
      };
    });

    const beforeSnapshot = campaign.recommendations.map((r) => ({
      channel: r.channel,
      selected: r.selected,
      budget: r.allocatedBudgetInr,
    }));

    campaign.recommendations = updatedRecommendations;
    campaign.updatedAt = new Date().toISOString();

    if (meaningfulChange) {
      await this.invalidateApprovalAndAssets(
        campaign,
        actor,
        'Selected channels or budget allocations changed after approval'
      );
    }

    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, assets, null);
    await this.repo.updateCampaign(campaign);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'plan.updated',
      entityType: 'plan',
      entityId: campaign.id,
      version: campaign.planVersion,
      summary: `Updated channel selections and budgets (${updatedRecommendations.filter((r) => r.selected).length} selected).`,
      beforeState: { channels: beforeSnapshot },
      afterState: {
        channels: updatedRecommendations.map((r) => ({
          channel: r.channel,
          selected: r.selected,
          budget: r.allocatedBudgetInr,
        })),
      },
    });

    return this.buildDetail(campaign);
  }

  async approvePlan(campaignId: string, actor: PublicUser): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    if (campaign.recommendations.length === 0) {
      throw new HttpError(409, 'Generate channel recommendations before approving a plan.');
    }

    const issues = validatePlanForApproval(campaign.brief, campaign.recommendations);
    if (issues.length > 0) {
      throw new HttpError(400, issues[0].message, issues);
    }

    const now = new Date().toISOString();
    campaign.planApproval = {
      approvedById: actor.id,
      approvedByEmail: actor.email,
      approvedByName: actor.name,
      approvedAt: now,
      version: campaign.planVersion,
    };
    campaign.lastInvalidationReason = null;
    campaign.updatedAt = now;

    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, assets, null);
    await this.repo.updateCampaign(campaign);

    const selected = campaign.recommendations.filter((r) => r.selected);
    const paidTotal = selected
      .filter((r) => r.category === 'paid')
      .reduce((sum, r) => sum + r.allocatedBudgetInr, 0);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'plan.approved',
      entityType: 'plan',
      entityId: campaign.id,
      version: campaign.planVersion,
      summary: `Approved marketing plan v${campaign.planVersion} with ${selected.length} channel(s) and ${formatInr(paidTotal)} paid budget.`,
      afterState: {
        planVersion: campaign.planVersion,
        selectedChannels: selected.map((c) => c.channel),
        paidBudgetInr: paidTotal,
      },
    });

    return this.buildDetail(campaign);
  }

  async generateAssets(campaignId: string, actor: PublicUser): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    // STRICT GATE: Block asset generation until current plan is approved
    if (!campaign.planApproval || campaign.planApproval.version !== campaign.planVersion) {
      throw new HttpError(
        409,
        'Asset generation is blocked until the current marketing plan is explicitly approved.'
      );
    }

    const selectedChannels = campaign.recommendations.filter((r) => r.selected);
    if (selectedChannels.length === 0) {
      throw new HttpError(409, 'Select and approve at least one channel before generating assets.');
    }

    // Remove previous stale assets and generate clean set for the newly approved plan version
    await this.repo.deleteAssetsByCampaign(campaign.id);

    const now = new Date().toISOString();
    const createdAssets: AssetRecord[] = [];

    const specs: Array<{ type: AssetRecord['type']; channel: ChannelKey | null }> = [
      ...selectedChannels.map((ch) => ({ type: 'ad_copy' as const, channel: ch.channel })),
      { type: 'landing_page', channel: null },
      { type: 'registration_form', channel: null },
    ];

    for (const spec of specs) {
      const generated = await this.generator.generateAsset({
        brief: campaign.brief,
        planChannels: selectedChannels,
        type: spec.type,
        channel: spec.channel,
        variantIndex: 0,
      });

      const baseAsset: AssetRecord = {
        id: `ast_${crypto.randomUUID().slice(0, 8)}`,
        campaignId: campaign.id,
        type: spec.type,
        channel: spec.channel,
        title: generated.title,
        content: generated.content,
        version: 1,
        planVersion: campaign.planVersion,
        variantIndex: 0,
        status: 'draft',
        isStale: false,
        validationErrors: [],
        approval: null,
        generatorSource: generated.source,
        createdAt: now,
        updatedAt: now,
      };

      baseAsset.validationErrors = validateAsset(baseAsset);
      if (baseAsset.validationErrors.length > 0) {
        baseAsset.status = 'needs_changes';
      }

      await this.repo.createAsset(baseAsset);
      createdAssets.push(baseAsset);
    }

    campaign.assetsGeneratedForPlanVersion = campaign.planVersion;
    campaign.status = this.deriveStatus(campaign, createdAssets, null);
    campaign.updatedAt = now;
    await this.repo.updateCampaign(campaign);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'assets.generated',
      entityType: 'asset',
      entityId: campaign.id,
      version: campaign.planVersion,
      summary: `Generated ${createdAssets.length} marketing assets (${selectedChannels.length} ad copy, 1 landing page, 1 registration form) for approved plan v${campaign.planVersion}.`,
      afterState: {
        assetIds: createdAssets.map((a) => ({ id: a.id, type: a.type, channel: a.channel })),
      },
    });

    return this.buildDetail(campaign);
  }

  async updateAsset(
    campaignId: string,
    assetId: string,
    input: { content?: unknown },
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    const asset = await this.repo.findAssetById(campaign.id, assetId);
    if (!asset) {
      throw new HttpError(404, 'Asset not found.');
    }
    if (asset.isStale || asset.planVersion !== campaign.planVersion) {
      throw new HttpError(409, 'Regenerate the full asset set for the current plan first.');
    }

    if (!input || typeof input.content !== 'object' || input.content === null) {
      throw new HttpError(400, 'Asset content object is required.');
    }

    // Never allow client to force status/approval fields
    const previousStatus = asset.status;
    const previousVersion = asset.version;
    const hadApproval = Boolean(asset.approval);

    if (asset.type === 'registration_form') {
      if (!isRegistrationFormContent(input.content)) {
        throw new HttpError(400, 'Registration form content must include a fields array.');
      }
      asset.content = input.content as RegistrationFormContent;
    } else {
      const incomingMap = input.content as Record<string, unknown>;
      const cleanMap: Record<string, string> = {};
      for (const [key, val] of Object.entries(incomingMap)) {
        cleanMap[key] = typeof val === 'string' ? val : String(val ?? '');
      }
      asset.content = cleanMap;
    }

    asset.version += 1;
    // Editing an asset ALWAYS revokes prior approval
    asset.approval = null;
    asset.generatorSource = 'manual';
    asset.updatedAt = new Date().toISOString();

    const issues = validateAsset(asset);
    asset.validationErrors = issues;
    asset.status = issues.length > 0 ? 'needs_changes' : 'draft';

    await this.repo.updateAsset(asset);

    if (hadApproval) {
      await this.audit.log({
        campaignId: campaign.id,
        actor,
        action: 'asset.approval_revoked',
        entityType: 'asset',
        entityId: asset.id,
        version: asset.version,
        summary: `Approval revoked on "${asset.title}" after manual edit (v${previousVersion} → v${asset.version}). Re-approval required.`,
        beforeState: { status: previousStatus, version: previousVersion },
        afterState: { status: asset.status, version: asset.version },
      });
    }

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'asset.updated',
      entityType: 'asset',
      entityId: asset.id,
      version: asset.version,
      summary: `Edited "${asset.title}" (v${asset.version})${
        issues.length > 0 ? ` — ${issues.length} validation issue(s) found` : ' — ready for review'
      }.`,
      beforeState: { status: previousStatus, version: previousVersion },
      afterState: { status: asset.status, version: asset.version, errorCount: issues.length },
    });

    const allAssets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, allAssets, null);
    campaign.updatedAt = asset.updatedAt;
    await this.repo.updateCampaign(campaign);

    return this.buildDetail(campaign);
  }

  async regenerateAsset(
    campaignId: string,
    assetId: string,
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    if (!campaign.planApproval || campaign.planApproval.version !== campaign.planVersion) {
      throw new HttpError(
        409,
        'Cannot regenerate assets while the marketing plan is unapproved. Approve the plan first.'
      );
    }

    const asset = await this.repo.findAssetById(campaign.id, assetId);
    if (!asset) {
      throw new HttpError(404, 'Asset not found.');
    }
    if (asset.isStale || asset.planVersion !== campaign.planVersion) {
      throw new HttpError(409, 'Regenerate the full asset set for the current plan first.');
    }

    const previousStatus = asset.status;
    const previousVersion = asset.version;
    const hadApproval = Boolean(asset.approval);
    const nextVariant = asset.variantIndex + 1;

    const generated = await this.generator.generateAsset({
      brief: campaign.brief,
      planChannels: campaign.recommendations.filter((r) => r.selected),
      type: asset.type,
      channel: asset.channel,
      variantIndex: nextVariant,
    });

    asset.content = generated.content;
    asset.title = generated.title;
    asset.variantIndex = nextVariant;
    asset.version += 1;
    asset.planVersion = campaign.planVersion;
    asset.isStale = false;
    // Regenerating ALWAYS revokes prior approval
    asset.approval = null;
    asset.generatorSource = generated.source;
    asset.updatedAt = new Date().toISOString();

    const issues = validateAsset(asset);
    asset.validationErrors = issues;
    asset.status = issues.length > 0 ? 'needs_changes' : 'draft';

    await this.repo.updateAsset(asset);

    if (hadApproval) {
      await this.audit.log({
        campaignId: campaign.id,
        actor,
        action: 'asset.approval_revoked',
        entityType: 'asset',
        entityId: asset.id,
        version: asset.version,
        summary: `Approval revoked on "${asset.title}" after regeneration (v${previousVersion} → v${asset.version}).`,
        beforeState: { status: previousStatus, version: previousVersion },
        afterState: { status: asset.status, version: asset.version },
      });
    }

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'asset.regenerated',
      entityType: 'asset',
      entityId: asset.id,
      version: asset.version,
      summary: `Regenerated "${asset.title}" (v${asset.version}, variant #${(nextVariant % 3) + 1}) using ${generated.source} generator.`,
      afterState: { status: asset.status, version: asset.version, errorCount: issues.length },
    });

    const allAssets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, allAssets, null);
    campaign.updatedAt = asset.updatedAt;
    await this.repo.updateCampaign(campaign);

    return this.buildDetail(campaign);
  }

  async approveAsset(
    campaignId: string,
    assetId: string,
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);
    this.assertNotLaunched(campaign);

    if (!campaign.planApproval || campaign.planApproval.version !== campaign.planVersion) {
      throw new HttpError(409, 'Approve the current marketing plan before approving assets.');
    }

    const asset = await this.repo.findAssetById(campaign.id, assetId);
    if (!asset) {
      throw new HttpError(404, 'Asset not found.');
    }
    if (asset.isStale || asset.planVersion !== campaign.planVersion) {
      throw new HttpError(409, 'Regenerate the full asset set for the current plan first.');
    }

    // Server-side validation is the absolute source of truth
    const issues = validateAsset(asset);
    if (issues.length > 0) {
      asset.validationErrors = issues;
      asset.status = 'needs_changes';
      asset.approval = null;
      asset.updatedAt = new Date().toISOString();
      await this.repo.updateAsset(asset);

      await this.audit.log({
        campaignId: campaign.id,
        actor,
        action: 'asset.validation_failed',
        entityType: 'asset',
        entityId: asset.id,
        version: asset.version,
        summary: `Approval blocked for "${asset.title}" (v${asset.version}): ${issues.length} validation error(s).`,
        afterState: { errors: issues.map((i) => i.message) },
      });

      throw new HttpError(
        400,
        `Cannot approve "${asset.title}" because ${issues.length} validation check(s) failed.`,
        issues
      );
    }

    const now = new Date().toISOString();
    asset.validationErrors = [];
    asset.status = 'approved';
    asset.approval = {
      approvedById: actor.id,
      approvedByEmail: actor.email,
      approvedByName: actor.name,
      approvedAt: now,
      version: asset.version,
    };
    asset.updatedAt = now;
    await this.repo.updateAsset(asset);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'asset.approved',
      entityType: 'asset',
      entityId: asset.id,
      version: asset.version,
      summary: `Approved "${asset.title}" (v${asset.version}) after passing all server-side checks.`,
      afterState: { status: 'approved', version: asset.version, channel: asset.channel },
    });

    const allAssets = await this.repo.listAssetsByCampaign(campaign.id);
    campaign.status = this.deriveStatus(campaign, allAssets, null);
    campaign.updatedAt = now;
    await this.repo.updateCampaign(campaign);

    return this.buildDetail(campaign);
  }

  async launchCampaign(
    campaignId: string,
    input: { confirmed?: unknown; idempotencyKey?: string },
    actor: PublicUser
  ): Promise<CampaignDetailPayload> {
    const campaign = await this.getCampaignOrThrow(campaignId);

    // Prevent accidental duplicate launches
    const existingLaunch = await this.repo.findLaunchByCampaign(campaign.id);
    if (existingLaunch) {
      throw new HttpError(
        409,
        `This campaign was already launched (simulated) at ${existingLaunch.launchedAt}. Duplicate launches are blocked.`
      );
    }

    // Explicit human confirmation flag required by server
    if (input?.confirmed !== true) {
      throw new HttpError(
        400,
        'Explicit launch confirmation is required (confirmed: true). No campaign is launched automatically.'
      );
    }

    const assets = await this.repo.listAssetsByCampaign(campaign.id);
    const readiness = this.evaluateLaunchReadiness(campaign, assets, null);
    if (!readiness.canLaunch) {
      throw new HttpError(
        409,
        readiness.blockers[0] || 'Campaign is not ready to launch.',
        readiness as unknown as Record<string, unknown>
      );
    }

    const selectedChannels = campaign.recommendations.filter((r) => r.selected);
    const totalAllocatedBudgetInr = selectedChannels
      .filter((r) => r.category === 'paid')
      .reduce((sum, r) => sum + r.allocatedBudgetInr, 0);
    const estimatedRegistrations = selectedChannels.reduce(
      (sum, r) => sum + computeEstimatedRegistrations(r.channel, r.allocatedBudgetInr),
      0
    );

    const currentAssets = assets.filter((a) => !a.isStale && a.planVersion === campaign.planVersion);
    const now = new Date().toISOString();

    const launchRecord: LaunchRecord = {
      id: `lch_${crypto.randomUUID().slice(0, 8)}`,
      campaignId: campaign.id,
      idempotencyKey:
        input.idempotencyKey && input.idempotencyKey.trim().length > 0
          ? input.idempotencyKey.trim().slice(0, 128)
          : `launch:${campaign.id}:v${campaign.planVersion}`,
      status: 'simulated_live',
      confirmed: true,
      launchedById: actor.id,
      launchedByEmail: actor.email,
      launchedByName: actor.name,
      launchedAt: now,
      planVersion: campaign.planVersion,
      eventSnapshot: structuredClone(campaign.brief),
      selectedChannels: structuredClone(selectedChannels),
      totalAllocatedBudgetInr,
      estimatedRegistrations,
      assetsSnapshot: currentAssets.map((a) => ({
        assetId: a.id,
        type: a.type,
        channel: a.channel,
        title: a.title,
        version: a.version,
        approvedAt: a.approval!.approvedAt,
        approvedByEmail: a.approval!.approvedByEmail,
      })),
      simulationDisclaimer:
        'SIMULATED LAUNCH ONLY: No real ads were published, no money was spent, no emails were sent, and no real student data was collected.',
    };

    try {
      await this.repo.createLaunch(launchRecord);
    } catch (err) {
      if (err instanceof DuplicateKeyError) {
        throw new HttpError(409, 'This campaign has already been launched. Duplicate launches are blocked.');
      }
      throw err;
    }

    campaign.status = 'launched';
    campaign.updatedAt = now;
    await this.repo.updateCampaign(campaign);

    await this.audit.log({
      campaignId: campaign.id,
      actor,
      action: 'launch.simulated',
      entityType: 'launch',
      entityId: launchRecord.id,
      version: campaign.planVersion,
      summary: `Confirmed simulated launch for "${campaign.brief.eventTitle}" with ${selectedChannels.length} channels (${formatInr(totalAllocatedBudgetInr)} paid budget) and ${currentAssets.length} approved assets.`,
      afterState: {
        launchId: launchRecord.id,
        status: launchRecord.status,
        totalAllocatedBudgetInr,
        estimatedRegistrations,
        assetsCount: currentAssets.length,
      },
    });

    return this.buildDetail(campaign);
  }

  async getAuditLogs(campaignId: string) {
    await this.getCampaignOrThrow(campaignId);
    return this.audit.listByCampaign(campaignId);
  }

  async parseBriefPrompt(prompt: string): Promise<Partial<EventBrief>> {
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 5) {
      throw new HttpError(400, 'Enter a short description of the event you want to plan.');
    }
    if (prompt.length > 600) {
      throw new HttpError(400, 'Prompt must be 600 characters or fewer.');
    }
    return this.generator.parseNaturalLanguageBrief(prompt.trim());
  }
}

export const CHANNEL_KEYS_LIST = Object.keys(CHANNEL_CONFIGS) as ChannelKey[];
