import mongoose, { Schema } from 'mongoose';

const UserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['marketing', 'advisor'], required: true },
    title: { type: String, required: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'users' }
);

const CampaignSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    brief: { type: Schema.Types.Mixed, required: true },
    briefVersion: { type: Number, required: true },
    status: { type: String, required: true },
    recommendations: { type: Schema.Types.Mixed, default: [] },
    planVersion: { type: Number, required: true },
    planApproval: { type: Schema.Types.Mixed, default: null },
    assetsGeneratedForPlanVersion: { type: Number, default: null },
    lastInvalidationReason: { type: String, default: null },
    createdById: { type: String, required: true },
    createdByEmail: { type: String, required: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'campaigns' }
);

const AssetSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    campaignId: { type: String, required: true, index: true },
    type: { type: String, enum: ['ad_copy', 'landing_page', 'registration_form'], required: true },
    channel: { type: String, default: null },
    title: { type: String, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    version: { type: Number, required: true },
    planVersion: { type: Number, required: true },
    variantIndex: { type: Number, required: true },
    status: { type: String, enum: ['draft', 'needs_changes', 'approved'], required: true },
    isStale: { type: Boolean, default: false },
    validationErrors: { type: Schema.Types.Mixed, default: [] },
    approval: { type: Schema.Types.Mixed, default: null },
    generatorSource: { type: String, enum: ['template', 'llm', 'manual'], required: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'assets' }
);

const LaunchRecordSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    // Unique constraint prevents accidental duplicate launches under concurrent requests
    campaignId: { type: String, required: true, unique: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ['simulated_live'], required: true },
    confirmed: { type: Boolean, required: true },
    launchedById: { type: String, required: true },
    launchedByEmail: { type: String, required: true },
    launchedByName: { type: String, required: true },
    launchedAt: { type: String, required: true },
    planVersion: { type: Number, required: true },
    eventSnapshot: { type: Schema.Types.Mixed, required: true },
    selectedChannels: { type: Schema.Types.Mixed, required: true },
    totalAllocatedBudgetInr: { type: Number, required: true },
    estimatedRegistrations: { type: Number, required: true },
    assetsSnapshot: { type: Schema.Types.Mixed, required: true },
    simulationDisclaimer: { type: String, required: true },
  },
  { versionKey: false, collection: 'launch_records' }
);

const AuditLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    campaignId: { type: String, required: true, index: true },
    actorId: { type: String, required: true },
    actorEmail: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['marketing', 'advisor'], required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    summary: { type: String, required: true },
    version: { type: Number, required: false },
    beforeState: { type: Schema.Types.Mixed, default: null },
    afterState: { type: Schema.Types.Mixed, default: null },
    timestamp: { type: String, required: true },
  },
  { versionKey: false, collection: 'audit_logs' }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const CampaignModel =
  mongoose.models.Campaign || mongoose.model('Campaign', CampaignSchema);
export const AssetModel = mongoose.models.Asset || mongoose.model('Asset', AssetSchema);
export const LaunchRecordModel =
  mongoose.models.LaunchRecord || mongoose.model('LaunchRecord', LaunchRecordSchema);
export const AuditLogModel =
  mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
