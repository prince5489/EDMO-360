import { convertLegacyText } from '../currency.js';
import crypto from 'node:crypto';
import { Repository } from '../db/repository.js';
import { AuditAction, AuditLogRecord, PublicUser } from '../types/index.js';

export interface AppendAuditParams {
  campaignId: string;
  actor: PublicUser;
  action: AuditAction;
  entityType: AuditLogRecord['entityType'];
  entityId: string;
  summary: string;
  version?: number;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

/**
 * Backend-only append-only audit logger.
 * No client endpoint exists to create, modify, or delete audit entries.
 */
export class AuditService {
  constructor(private readonly repo: Repository) {}

  async log(params: AppendAuditParams): Promise<AuditLogRecord> {
    const entry: AuditLogRecord = {
      id: `aud_${crypto.randomUUID()}`,
      campaignId: params.campaignId,
      actorId: params.actor.id,
      actorEmail: params.actor.email,
      actorName: params.actor.name,
      actorRole: params.actor.role,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary,
      version: params.version,
      beforeState: params.beforeState ?? null,
      afterState: params.afterState ?? null,
      timestamp: new Date().toISOString(),
    };
    return this.repo.appendAuditLog(entry);
  }

  async listByCampaign(campaignId: string): Promise<AuditLogRecord[]> {
    const logs = await this.repo.listAuditLogs(campaignId);
    // Keep historical records intact and convert the generated budget label for display.
    return logs.map(log => ({
      ...log,
      summary: log.summary.replace(/(budget: |and |\()\$[\d,]+(?:\.\d+)?(?= paid budget|\)\.)/g, convertLegacyText),
    }));
  }
}
