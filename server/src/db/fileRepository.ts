import { upgradeCurrency } from '../currency.js';
import fs from 'node:fs';
import path from 'node:path';
import {
  AssetRecord,
  AuditLogRecord,
  CampaignRecord,
  LaunchRecord,
  UserRecord,
} from '../types/index.js';
import { DuplicateKeyError, Repository } from './repository.js';

interface StoreSnapshot {
  users: UserRecord[];
  campaigns: CampaignRecord[];
  assets: AssetRecord[];
  launches: LaunchRecord[];
  auditLogs: AuditLogRecord[];
}

function emptySnapshot(): StoreSnapshot {
  return {
    users: [],
    campaigns: [],
    assets: [],
    launches: [],
    auditLogs: [],
  };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Durable atomic JSON file repository used when MONGODB_URI is not configured
 * (zero-config local development), or pure in-memory mode for isolated tests.
 * Uses write-to-temp-then-rename so partial writes never corrupt state.
 */
export class FileRepository implements Repository {
  readonly mode: 'file' | 'memory';
  private readonly filePath: string | null;
  private data: StoreSnapshot = emptySnapshot();

  constructor(filePath: string | null) {
    this.filePath = filePath;
    this.mode = filePath ? 'file' : 'memory';
  }

  async init(): Promise<void> {
    if (!this.filePath) {
      this.data = emptySnapshot();
      return;
    }
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreSnapshot>;
        for (const record of [...(parsed.campaigns ?? []), ...(parsed.launches ?? [])]) {
          upgradeCurrency(record);
        }
        this.data = {
          users: parsed.users ?? [],
          campaigns: parsed.campaigns ?? [],
          assets: parsed.assets ?? [],
          launches: parsed.launches ?? [],
          auditLogs: parsed.auditLogs ?? [],
        };
      } catch (cause) {
        throw new Error(`Cannot read ${this.filePath}. Existing data was left untouched.`, { cause });
      }
    } else {
      this.data = emptySnapshot();
      this.persist();
    }
  }

  async close(): Promise<void> {
    // Nothing to disconnect
  }

  private persist(): void {
    if (!this.filePath) return;
    const tempPath = `${this.filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tempPath, this.filePath);
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.toLowerCase().trim();
    const user = this.data.users.find((u) => u.email.toLowerCase() === normalized);
    return user ? clone(user) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const user = this.data.users.find((u) => u.id === id);
    return user ? clone(user) : null;
  }

  async upsertUser(user: UserRecord): Promise<UserRecord> {
    const existing = await this.findUserByEmail(user.email);
    if (existing) return existing;
    this.data.users.push(clone(user));
    this.persist();
    return clone(user);
  }

  async listCampaigns(): Promise<CampaignRecord[]> {
    return clone(this.data.campaigns).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async findCampaignById(id: string): Promise<CampaignRecord | null> {
    const campaign = this.data.campaigns.find((c) => c.id === id);
    return campaign ? clone(campaign) : null;
  }

  async createCampaign(campaign: CampaignRecord): Promise<CampaignRecord> {
    this.data.campaigns.push(clone(campaign));
    this.persist();
    return clone(campaign);
  }

  async updateCampaign(campaign: CampaignRecord): Promise<CampaignRecord> {
    const idx = this.data.campaigns.findIndex((c) => c.id === campaign.id);
    if (idx === -1) {
      throw new Error(`Campaign not found: ${campaign.id}`);
    }
    this.data.campaigns[idx] = clone(campaign);
    this.persist();
    return clone(campaign);
  }

  async listAssetsByCampaign(campaignId: string): Promise<AssetRecord[]> {
    return clone(this.data.assets.filter((a) => a.campaignId === campaignId)).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
  }

  async findAssetById(campaignId: string, assetId: string): Promise<AssetRecord | null> {
    const asset = this.data.assets.find((a) => a.campaignId === campaignId && a.id === assetId);
    return asset ? clone(asset) : null;
  }

  async createAsset(asset: AssetRecord): Promise<AssetRecord> {
    this.data.assets.push(clone(asset));
    this.persist();
    return clone(asset);
  }

  async updateAsset(asset: AssetRecord): Promise<AssetRecord> {
    const idx = this.data.assets.findIndex(
      (a) => a.campaignId === asset.campaignId && a.id === asset.id
    );
    if (idx === -1) {
      throw new Error(`Asset not found: ${asset.id}`);
    }
    this.data.assets[idx] = clone(asset);
    this.persist();
    return clone(asset);
  }

  async deleteAssetsByCampaign(campaignId: string): Promise<void> {
    this.data.assets = this.data.assets.filter((a) => a.campaignId !== campaignId);
    this.persist();
  }

  async findLaunchByCampaign(campaignId: string): Promise<LaunchRecord | null> {
    const record = this.data.launches.find((l) => l.campaignId === campaignId);
    return record ? clone(record) : null;
  }

  async createLaunch(launch: LaunchRecord): Promise<LaunchRecord> {
    const dupCampaign = this.data.launches.some((l) => l.campaignId === launch.campaignId);
    const dupKey = this.data.launches.some((l) => l.idempotencyKey === launch.idempotencyKey);
    if (dupCampaign || dupKey) {
      throw new DuplicateKeyError('This campaign has already been launched.');
    }
    this.data.launches.push(clone(launch));
    this.persist();
    return clone(launch);
  }

  async listAuditLogs(campaignId: string): Promise<AuditLogRecord[]> {
    return clone(this.data.auditLogs.filter((l) => l.campaignId === campaignId)).sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp)
    );
  }

  async appendAuditLog(log: AuditLogRecord): Promise<AuditLogRecord> {
    this.data.auditLogs.push(clone(log));
    this.persist();
    return clone(log);
  }
}
