import { ChannelKey } from '../config/channelConfig.js';

export type UserRole = 'marketing' | 'advisor';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  title: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  title: string;
}

export interface EventBrief {
  institution: string;
  eventType: 'webinar' | 'open_house' | 'information_session' | 'workshop' | 'virtual_tour';
  program: string;
  eventTitle: string;
  /** Local wall-clock date-time string, e.g. "2027-01-14T18:00" */
  eventDateTime: string;
  timezone: string;
  targetAudience: string;
  registrationGoal: number;
  totalBudgetInr: number;
}

export interface ChannelRecommendation {
  channel: ChannelKey;
  channelName: string;
  category: 'paid' | 'owned';
  targetAudience: string;
  rationale: string;
  selected: boolean;
  allocatedBudgetInr: number;
  illustrativeCprInr: number | null;
  cprAssumptionNote: string;
  estimatedRegistrations: number;
}

export interface ApprovalRecord {
  approvedById: string;
  approvedByEmail: string;
  approvedByName: string;
  approvedAt: string;
  version: number;
}

export type CampaignStatus =
  | 'draft'
  | 'recommended'
  | 'plan_approved'
  | 'assets_in_review'
  | 'ready_to_launch'
  | 'launched';

export interface CampaignRecord {
  id: string;
  brief: EventBrief;
  briefVersion: number;
  status: CampaignStatus;
  recommendations: ChannelRecommendation[];
  planVersion: number;
  planApproval: ApprovalRecord | null;
  assetsGeneratedForPlanVersion: number | null;
  lastInvalidationReason: string | null;
  createdById: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export type AssetType = 'ad_copy' | 'landing_page' | 'registration_form';

export type AssetStatus = 'draft' | 'needs_changes' | 'approved';

export interface ValidationIssue {
  field: string;
  rule: 'length_limit' | 'required' | 'prohibited_claim' | 'consent_missing' | 'stale_asset';
  message: string;
  suggestion?: string;
}

export interface FormFieldSchema {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  options?: string[];
  /** Explicit schema flag identifying an email marketing consent checkbox */
  isConsentField?: boolean;
  /** Default state for checkboxes (email consent MUST default to false) */
  defaultChecked?: boolean;
  helpText?: string;
}

export interface RegistrationFormContent {
  title: string;
  subtitle: string;
  submitLabel: string;
  privacyNote: string;
  fields: FormFieldSchema[];
}

export interface AssetRecord {
  id: string;
  campaignId: string;
  type: AssetType;
  channel: ChannelKey | null;
  title: string;
  /**
   * For ad_copy: key-value map matching channel adFieldLimits
   * For landing_page: key-value map matching LANDING_PAGE_LIMITS (benefits as newline-delimited string)
   * For registration_form: RegistrationFormContent
   */
  content: Record<string, string> | RegistrationFormContent;
  version: number;
  planVersion: number;
  variantIndex: number;
  status: AssetStatus;
  isStale: boolean;
  validationErrors: ValidationIssue[];
  approval: ApprovalRecord | null;
  generatorSource: 'template' | 'llm' | 'manual';
  createdAt: string;
  updatedAt: string;
}

export interface LaunchAssetSnapshot {
  assetId: string;
  type: AssetType;
  channel: ChannelKey | null;
  title: string;
  version: number;
  approvedAt: string;
  approvedByEmail: string;
}

export interface LaunchRecord {
  id: string;
  campaignId: string;
  idempotencyKey: string;
  status: 'simulated_live';
  confirmed: true;
  launchedById: string;
  launchedByEmail: string;
  launchedByName: string;
  launchedAt: string;
  planVersion: number;
  eventSnapshot: EventBrief;
  selectedChannels: ChannelRecommendation[];
  totalAllocatedBudgetInr: number;
  estimatedRegistrations: number;
  assetsSnapshot: LaunchAssetSnapshot[];
  simulationDisclaimer: string;
}

export type AuditAction =
  | 'campaign.created'
  | 'brief.updated'
  | 'recommendations.generated'
  | 'plan.updated'
  | 'plan.approved'
  | 'plan.invalidated'
  | 'assets.generated'
  | 'asset.updated'
  | 'asset.regenerated'
  | 'asset.approved'
  | 'asset.approval_revoked'
  | 'asset.validation_failed'
  | 'launch.simulated';

export interface AuditLogRecord {
  id: string;
  campaignId: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  action: AuditAction;
  entityType: 'campaign' | 'brief' | 'plan' | 'asset' | 'launch';
  entityId: string;
  summary: string;
  version?: number;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  timestamp: string;
}

export interface CampaignSummaryStats {
  selectedChannelCount: number;
  selectedPaidBudgetInr: number;
  remainingBudgetInr: number;
  isOverBudget: boolean;
  estimatedTotalRegistrations: number;
  goalProgressPercent: number;
  requiredAssetsCount: number;
  approvedAssetsCount: number;
  invalidAssetsCount: number;
  staleAssetsCount: number;
}
