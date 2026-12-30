import { upgradeCurrency } from '../currency.js';
import mongoose from 'mongoose';
import {
  AssetRecord,
  AuditLogRecord,
  CampaignRecord,
  LaunchRecord,
  UserRecord,
} from '../types/index.js';
import {
  AssetModel,
  AuditLogModel,
  CampaignModel,
  LaunchRecordModel,
  UserModel,
} from './mongoModels.js';
import { DuplicateKeyError, Repository } from './repository.js';

function stripMongoId<T>(doc: Record<string, unknown> | null): T | null {
  if (!doc) return null;
  const copy = { ...doc };
  delete copy._id;
  upgradeCurrency(copy);
  return copy as T;
}

function stripMongoIds<T>(docs: Record<string, unknown>[]): T[] {
  return docs.map((d) => stripMongoId<T>(d)!);
}

export class MongoRepository implements Repository {
  readonly mode = 'mongodb' as const;
  private readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  async init(): Promise<void> {
    await mongoose.connect(this.uri);
    await Promise.all([
      UserModel.init(),
      CampaignModel.init(),
      AssetModel.init(),
      LaunchRecordModel.init(),
      AuditLogModel.init(),
    ]);
  }

  async close(): Promise<void> {
    await mongoose.disconnect();
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const doc = await UserModel.findOne({ email: email.toLowerCase().trim() }).lean();
    return stripMongoId<UserRecord>(doc as Record<string, unknown> | null);
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const doc = await UserModel.findOne({ id }).lean();
    return stripMongoId<UserRecord>(doc as Record<string, unknown> | null);
  }

  async upsertUser(user: UserRecord): Promise<UserRecord> {
    const existing = await this.findUserByEmail(user.email);
    if (existing) return existing;
    await UserModel.create(user);
    return user;
  }

  async listCampaigns(): Promise<CampaignRecord[]> {
    const docs = await CampaignModel.find().sort({ updatedAt: -1 }).lean();
    return stripMongoIds<CampaignRecord>(docs as Record<string, unknown>[]);
  }

  async findCampaignById(id: string): Promise<CampaignRecord | null> {
    const doc = await CampaignModel.findOne({ id }).lean();
    return stripMongoId<CampaignRecord>(doc as Record<string, unknown> | null);
  }

  async createCampaign(campaign: CampaignRecord): Promise<CampaignRecord> {
    await CampaignModel.create(campaign);
    return campaign;
  }

  async updateCampaign(campaign: CampaignRecord): Promise<CampaignRecord> {
    await CampaignModel.findOneAndUpdate({ id: campaign.id }, { $set: campaign }, { new: true });
    return campaign;
  }

  async listAssetsByCampaign(campaignId: string): Promise<AssetRecord[]> {
    const docs = await AssetModel.find({ campaignId }).sort({ createdAt: 1 }).lean();
    return stripMongoIds<AssetRecord>(docs as Record<string, unknown>[]);
  }

  async findAssetById(campaignId: string, assetId: string): Promise<AssetRecord | null> {
    const doc = await AssetModel.findOne({ id: assetId, campaignId }).lean();
    return stripMongoId<AssetRecord>(doc as Record<string, unknown> | null);
  }

  async createAsset(asset: AssetRecord): Promise<AssetRecord> {
    await AssetModel.create(asset);
    return asset;
  }

  async updateAsset(asset: AssetRecord): Promise<AssetRecord> {
    await AssetModel.findOneAndUpdate(
      { id: asset.id, campaignId: asset.campaignId },
      { $set: asset },
      { new: true }
    );
    return asset;
  }

  async deleteAssetsByCampaign(campaignId: string): Promise<void> {
    await AssetModel.deleteMany({ campaignId });
  }

  async findLaunchByCampaign(campaignId: string): Promise<LaunchRecord | null> {
    const doc = await LaunchRecordModel.findOne({ campaignId }).lean();
    return stripMongoId<LaunchRecord>(doc as Record<string, unknown> | null);
  }

  async createLaunch(launch: LaunchRecord): Promise<LaunchRecord> {
    try {
      await LaunchRecordModel.create(launch);
      return launch;
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        throw new DuplicateKeyError('This campaign has already been launched.');
      }
      throw err;
    }
  }

  async listAuditLogs(campaignId: string): Promise<AuditLogRecord[]> {
    const docs = await AuditLogModel.find({ campaignId }).sort({ timestamp: -1 }).lean();
    return stripMongoIds<AuditLogRecord>(docs as Record<string, unknown>[]);
  }

  async appendAuditLog(log: AuditLogRecord): Promise<AuditLogRecord> {
    await AuditLogModel.create(log);
    return log;
  }
}
