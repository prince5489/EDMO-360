export type UserRole = 'marketing' | 'advisor';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  title: string;
}

export type ChannelKey =
  | 'meta_ads'
  | 'linkedin_ads'
  | 'google_search'
  | 'retargeting'
  | 'organic_social'
  | 'email_marketing';

export interface FieldLimitConfig {
  label: string;
  maxLength: number;
  required: boolean;
  multiline?: boolean;
  helpText?: string;
}

export interface ChannelConfig {
  key: ChannelKey;
  name: string;
  category: 'paid' | 'owned';
  illustrativeCprInr: number | null;
  cprAssumptionNote: string;
  defaultShare: number;
  formatSummary: string;
  adFieldLimits: Record<string, FieldLimitConfig>;
}

export interface AppConfig {
  channels: ChannelConfig[];
  landingPageLimits: Record<string, FieldLimitConfig>;
  eventTypes: Array<{ value: EventBrief['eventType']; label: string }>;
  timezones: Array<{ value: string; label: string }>;
  generatorProvider: 'template' | 'llm';
  prohibitedCheckerLimitations: string;
}

export interface EventBrief {
  institution: string;
  eventType: 'webinar' | 'open_house' | 'information_session' | 'workshop' | 'virtual_tour';
  program: string;
  eventTitle: string;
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
  isConsentField?: boolean;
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

export interface AuditLogRecord {
  id: string;
  campaignId: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: 'campaign' | 'brief' | 'plan' | 'asset' | 'launch';
  entityId: string;
  summary: string;
  version?: number;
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

export interface LaunchReadiness {
  canLaunch: boolean;
  blockers: string[];
  missingAssets: string[];
  unapprovedAssets: Array<{ assetId: string; title: string; status: string }>;
  validationIssues: Array<{ assetId: string; title: string; issues: ValidationIssue[] }>;
}

export interface CampaignDetailPayload {
  campaign: CampaignRecord;
  assets: AssetRecord[];
  launch: LaunchRecord | null;
  summary: CampaignSummaryStats;
  launchReadiness: LaunchReadiness;
}

export interface CampaignListItem {
  campaign: CampaignRecord;
  summary: CampaignSummaryStats;
  launchStatus: LaunchRecord['status'] | null;
}
