import { formatInr } from '../currency.js';
import { z } from 'zod';
import {
  CHANNEL_CONFIGS,
  ChannelKey,
  EVENT_TYPES,
  LANDING_PAGE_LIMITS,
  PROHIBITED_CLAIM_RULES,
  TIMEZONES,
} from '../config/channelConfig.js';
import {
  AssetRecord,
  CampaignSummaryStats,
  ChannelRecommendation,
  EventBrief,
  RegistrationFormContent,
  ValidationIssue,
} from '../types/index.js';

export const eventTypeValues = EVENT_TYPES.map((e) => e.value) as [
  'webinar',
  'open_house',
  'information_session',
  'workshop',
  'virtual_tour',
];

export const timezoneValues = TIMEZONES.map((t) => t.value) as [string, ...string[]];

export const briefSchema = z.object({
  institution: z.string().trim().min(2, 'Institution name is required.').max(100).default('Connected University'),
  eventType: z.enum(eventTypeValues, {
    errorMap: () => ({ message: 'Select a valid event type.' }),
  }),
  program: z.string().trim().min(2, 'Program name is required.').max(100),
  eventTitle: z.string().trim().min(4, 'Event title must be at least 4 characters.').max(140),
  eventDateTime: z
    .string()
    .trim()
    .min(10, 'Event date and time is required.')
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Enter a valid event date and time.'),
  timezone: z
    .string()
    .trim()
    .refine((val) => timezoneValues.includes(val), 'Select a supported time zone.'),
  targetAudience: z.string().trim().min(3, 'Target audience is required.').max(200),
  registrationGoal: z
    .number({ invalid_type_error: 'Registration goal must be a number.' })
    .int('Registration goal must be a whole number.')
    .positive('Registration goal must be a positive integer.'),
  totalBudgetInr: z
    .number({ invalid_type_error: 'Total budget must be a number.' })
    .finite('Total budget must be finite.')
    .min(0, 'Total paid budget cannot be negative.')
    .max(92_840_000, 'Total paid budget exceeds the ₹9,28,40,000 prototype limit.'),
});

export const planUpdateSchema = z.object({
  channels: z
    .array(
      z.object({
        channel: z.enum([
          'meta_ads',
          'linkedin_ads',
          'google_search',
          'retargeting',
          'organic_social',
          'email_marketing',
        ]),
        selected: z.boolean(),
        allocatedBudgetInr: z
          .number({ invalid_type_error: 'Budget allocation must be a number.' })
          .finite('Budget allocation must be finite.')
          .min(0, 'Budget allocation cannot be negative.')
          .max(92_840_000, 'Budget allocation exceeds prototype limit.'),
      })
    )
    .min(1, 'At least one channel entry is required.'),
});

export function validateBrief(input: unknown): {
  success: boolean;
  data?: EventBrief;
  errors: ValidationIssue[];
} {
  const result = briefSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data, errors: [] };
  }
  const errors: ValidationIssue[] = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'brief',
    rule: 'required',
    message: issue.message,
  }));
  return { success: false, errors };
}

/**
 * Computes estimated registrations safely without dividing by zero.
 * For zero-cost owned channels (illustrativeCprInr === null), returns 0.
 */
export function computeEstimatedRegistrations(
  channel: ChannelKey,
  allocatedBudgetInr: number
): number {
  const cfg = CHANNEL_CONFIGS[channel];
  if (cfg.category === 'owned' || !cfg.illustrativeCprInr || cfg.illustrativeCprInr <= 0) {
    return 0;
  }
  if (!Number.isFinite(allocatedBudgetInr) || allocatedBudgetInr <= 0) {
    return 0;
  }
  return Math.floor(Math.round(allocatedBudgetInr * 100) / Math.round(cfg.illustrativeCprInr * 100));
}

/**
 * Checks a single text field for prohibited admission/outcome guarantee phrases.
 */
export function checkProhibitedClaims(field: string, text: string): ValidationIssue[] {
  if (!text || !text.trim()) return [];
  // Normalize excessive whitespace while keeping original casing-insensitive match
  const normalized = text.replace(/\s+/g, ' ').trim();
  const issues: ValidationIssue[] = [];
  const seenRules = new Set<string>();

  for (const rule of PROHIBITED_CLAIM_RULES) {
    if (seenRules.has(rule.id)) continue;
    const match = normalized.match(rule.pattern);
    if (match) {
      seenRules.add(rule.id);
      issues.push({
        field,
        rule: 'prohibited_claim',
        message: `Prohibited claim detected ("${match[0]}"): ${rule.label}.`,
        suggestion: rule.suggestion,
      });
    }
  }
  return issues;
}

/**
 * Type guard checking if content is a RegistrationFormContent object.
 */
export function isRegistrationFormContent(content: unknown): content is RegistrationFormContent {
  if (!content || typeof content !== 'object') return false;
  const candidate = content as Partial<RegistrationFormContent>;
  return Array.isArray(candidate.fields);
}

/**
 * Validates a registration form schema to guarantee:
 *  - An explicit checkbox field marked `isConsentField: true` exists in `fields[]`
 *  - It represents email/communications consent (not merely mentioning "consent" elsewhere)
 *  - Its default state is UNCHECKED (`defaultChecked === false`)
 *  - No prohibited claims appear in form copy
 */
export function validateRegistrationForm(content: RegistrationFormContent): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!content.title || content.title.trim().length < 3) {
    issues.push({ field: 'title', rule: 'required', message: 'Form title is required.' });
  } else {
    issues.push(...checkProhibitedClaims('title', content.title));
  }

  if (!content.subtitle || content.subtitle.trim().length < 3) {
    issues.push({ field: 'subtitle', rule: 'required', message: 'Form subtitle is required.' });
  } else {
    issues.push(...checkProhibitedClaims('subtitle', content.subtitle));
  }

  if (!content.submitLabel || content.submitLabel.trim().length < 2) {
    issues.push({ field: 'submitLabel', rule: 'required', message: 'Submit button label is required.' });
  } else if (content.submitLabel.length > 40) {
    issues.push({
      field: 'submitLabel',
      rule: 'length_limit',
      message: `Submit button label must be 40 characters or fewer (currently ${content.submitLabel.length}).`,
    });
  } else {
    issues.push(...checkProhibitedClaims('submitLabel', content.submitLabel));
  }

  if (content.privacyNote) {
    issues.push(...checkProhibitedClaims('privacyNote', content.privacyNote));
  }

  if (!Array.isArray(content.fields) || content.fields.length === 0) {
    issues.push({
      field: 'fields',
      rule: 'required',
      message: 'Registration form must include at least one input field.',
    });
    return issues;
  }

  const hasEmailField = content.fields.some((f) => f.type === 'email');
  if (!hasEmailField) {
    issues.push({
      field: 'fields',
      rule: 'required',
      message: 'Registration form must include an email input field.',
    });
  }

  // Strictly inspect the schema fields[] for a real email-consent checkbox
  const consentFields = content.fields.filter((f) => f.type === 'checkbox' && f.isConsentField === true);
  if (consentFields.length === 0) {
    issues.push({
      field: 'fields.email_consent',
      rule: 'consent_missing',
      message:
        'Missing required email-consent checkbox field in the form schema (type: "checkbox", isConsentField: true). Mentioning "consent" in free text does not satisfy this check.',
      suggestion:
        'Add an unchecked checkbox field explicitly labeled for email marketing/event communications consent.',
    });
  } else {
    const emailConsent = consentFields.find((f) =>
      /\b(email|e-mail|updates?|communications?|messages?|contact)\b/i.test(f.label || '')
    );
    if (!emailConsent) {
      issues.push({
        field: 'fields.email_consent',
        rule: 'consent_missing',
        message:
          'The consent checkbox label must clearly describe permission to send email communications or event updates.',
        suggestion:
          'Example label: "Yes, I consent to receive email updates about this event and related Connected University programs."',
      });
    } else if (emailConsent.defaultChecked !== false) {
      issues.push({
        field: 'fields.email_consent',
        rule: 'consent_missing',
        message: 'The email-consent checkbox must be unchecked by default (defaultChecked: false).',
        suggestion: 'Uncheck the default state so prospective students must opt in explicitly.',
      });
    }
  }

  for (const field of content.fields) {
    issues.push(...checkProhibitedClaims(`field.${field.name}`, field.label || ''));
    if (field.helpText) {
      issues.push(...checkProhibitedClaims(`field.${field.name}.helpText`, field.helpText));
    }
  }

  return issues;
}

/**
 * Validates any campaign asset (ad copy, landing page, or registration form).
 * Server-side source of truth called on edit, regenerate, approve, and launch.
 */
export function validateAsset(asset: Pick<AssetRecord, 'type' | 'channel' | 'content' | 'isStale'>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (asset.isStale) {
    issues.push({
      field: 'asset',
      rule: 'stale_asset',
      message: 'This asset is stale because the brief or approved plan changed. Regenerate or replace it after re-approving the plan.',
    });
  }

  if (asset.type === 'registration_form') {
    if (!isRegistrationFormContent(asset.content)) {
      issues.push({
        field: 'fields',
        rule: 'consent_missing',
        message: 'Registration form content must contain a structured fields array.',
      });
      return issues;
    }
    return [...issues, ...validateRegistrationForm(asset.content)];
  }

  const contentMap = (asset.content ?? {}) as Record<string, string>;
  const fieldRules =
    asset.type === 'landing_page'
      ? LANDING_PAGE_LIMITS
      : asset.channel
        ? CHANNEL_CONFIGS[asset.channel]?.adFieldLimits
        : null;

  if (!fieldRules) {
    issues.push({
      field: 'channel',
      rule: 'required',
      message: 'Asset is missing a valid channel configuration.',
    });
    return issues;
  }

  for (const [key, rule] of Object.entries(fieldRules)) {
    const rawValue = typeof contentMap[key] === 'string' ? contentMap[key] : '';
    const trimmed = rawValue.trim();

    if (rule.required && trimmed.length === 0) {
      issues.push({
        field: key,
        rule: 'required',
        message: `${rule.label} is required.`,
      });
      continue;
    }

    if (rawValue.length > rule.maxLength) {
      issues.push({
        field: key,
        rule: 'length_limit',
        message: `${rule.label} exceeds the ${rule.maxLength}-character limit (${rawValue.length}/${rule.maxLength}).`,
        suggestion: `Shorten ${rule.label.toLowerCase()} by at least ${rawValue.length - rule.maxLength} character(s).`,
      });
    }

    issues.push(...checkProhibitedClaims(key, rawValue));
  }

  return issues;
}

/**
 * Validates that a plan can be explicitly approved.
 */
export function validatePlanForApproval(
  brief: EventBrief,
  recommendations: ChannelRecommendation[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const selected = recommendations.filter((r) => r.selected);

  if (selected.length === 0) {
    issues.push({
      field: 'channels',
      rule: 'required',
      message: 'Select at least one marketing channel before approving the plan.',
    });
    return issues;
  }

  let selectedPaidTotal = 0;
  for (const rec of selected) {
    if (!Number.isFinite(rec.allocatedBudgetInr) || rec.allocatedBudgetInr < 0) {
      issues.push({
        field: rec.channel,
        rule: 'required',
        message: `${rec.channelName} budget cannot be negative or invalid.`,
      });
    }
    if (rec.category === 'paid') {
      selectedPaidTotal += rec.allocatedBudgetInr;
    } else if (rec.allocatedBudgetInr > 0) {
      issues.push({
        field: rec.channel,
        rule: 'required',
        message: `${rec.channelName} is a zero-cost owned channel and must have a ₹0 paid allocation.`,
      });
    }
  }

  if (selectedPaidTotal > brief.totalBudgetInr + 0.001) {
    issues.push({
      field: 'totalBudgetInr',
      rule: 'length_limit',
      message: `Selected paid budget (${formatInr(selectedPaidTotal)}) exceeds total paid budget (${formatInr(brief.totalBudgetInr)}).`,
      suggestion: `Reduce allocations by ${formatInr(selectedPaidTotal - brief.totalBudgetInr)} or update the event brief budget.`,
    });
  }

  return issues;
}

/**
 * Computes live summary metrics from persisted campaign and asset state.
 */
export function computeSummaryStats(
  brief: EventBrief,
  recommendations: ChannelRecommendation[],
  assets: AssetRecord[]
): CampaignSummaryStats {
  const selected = recommendations.filter((r) => r.selected);
  const selectedPaidBudgetInr = selected
    .filter((r) => r.category === 'paid')
    .reduce((sum, r) => sum + (Number.isFinite(r.allocatedBudgetInr) ? r.allocatedBudgetInr : 0), 0);

  const estimatedTotalRegistrations = selected.reduce(
    (sum, r) => sum + computeEstimatedRegistrations(r.channel, r.allocatedBudgetInr),
    0
  );

  const remainingBudgetInr = Math.round((brief.totalBudgetInr - selectedPaidBudgetInr) * 100) / 100;
  const goalProgressPercent =
    brief.registrationGoal > 0
      ? Math.min(100, Math.round((estimatedTotalRegistrations / brief.registrationGoal) * 100))
      : 0;

  const currentAssets = assets.filter((a) => !a.isStale);
  const approvedAssetsCount = currentAssets.filter(
    (a) => a.status === 'approved' && a.validationErrors.length === 0
  ).length;
  const invalidAssetsCount = currentAssets.filter((a) => a.validationErrors.length > 0).length;
  const staleAssetsCount = assets.filter((a) => a.isStale).length;
  // Required assets: 1 ad_copy per selected channel + 1 landing_page + 1 registration_form
  const requiredAssetsCount = selected.length > 0 ? selected.length + 2 : 0;

  return {
    selectedChannelCount: selected.length,
    selectedPaidBudgetInr: Math.round(selectedPaidBudgetInr * 100) / 100,
    remainingBudgetInr,
    isOverBudget: selectedPaidBudgetInr > brief.totalBudgetInr + 0.001,
    estimatedTotalRegistrations,
    goalProgressPercent,
    requiredAssetsCount,
    approvedAssetsCount,
    invalidAssetsCount,
    staleAssetsCount,
  };
}
