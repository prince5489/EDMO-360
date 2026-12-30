import {
  AssetRecord,
  AuditLogRecord,
  CampaignRecord,
  LaunchRecord,
  UserRecord,
} from '../types/index.js';

export class DuplicateKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateKeyError';
  }
}

export interface Repository {
  readonly mode: 'mongodb' | 'file' | 'memory';
  init(): Promise<void>;
  close(): Promise<void>;

  // Users
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  upsertUser(user: UserRecord): Promise<UserRecord>;

  // Campaigns
  listCampaigns(): Promise<CampaignRecord[]>;
  findCampaignById(id: string): Promise<CampaignRecord | null>;
  createCampaign(campaign: CampaignRecord): Promise<CampaignRecord>;
  updateCampaign(campaign: CampaignRecord): Promise<CampaignRecord>;

  // Assets
  listAssetsByCampaign(campaignId: string): Promise<AssetRecord[]>;
  findAssetById(campaignId: string, assetId: string): Promise<AssetRecord | null>;
  createAsset(asset: AssetRecord): Promise<AssetRecord>;
  updateAsset(asset: AssetRecord): Promise<AssetRecord>;
  deleteAssetsByCampaign(campaignId: string): Promise<void>;

  // Launches (enforces unique launch per campaignId for idempotency)
  findLaunchByCampaign(campaignId: string): Promise<LaunchRecord | null>;
  createLaunch(launch: LaunchRecord): Promise<LaunchRecord>;

  // Audit logs (append-only)
  listAuditLogs(campaignId: string): Promise<AuditLogRecord[]>;
  appendAuditLog(log: AuditLogRecord): Promise<AuditLogRecord>;
}
