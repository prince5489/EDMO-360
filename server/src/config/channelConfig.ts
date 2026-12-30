/**
 * SINGLE SOURCE OF TRUTH for channel assumptions, copy character limits,
 * and prohibited claims rules.
 *
 * Served to the frontend via GET /api/config so UI counters and server-side
 * enforcement never drift apart.
 */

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
  /**
   * Illustrative Cost Per Registration (INR) used ONLY for planning estimates.
   * Zero-cost owned channels set this to null and NEVER divide by zero.
   */
  illustrativeCprInr: number | null;
  cprAssumptionNote: string;
  defaultShare: number; // Default share of paid budget (sums to 1.0 across paid channels)
  formatSummary: string;
  adFieldLimits: Record<string, FieldLimitConfig>;
}

export const CHANNEL_CONFIGS: Record<ChannelKey, ChannelConfig> = {
  meta_ads: {
    key: 'meta_ads',
    name: 'Meta Ads',
    category: 'paid',
    illustrativeCprInr: 2599.52,
    cprAssumptionNote:
      'Illustrative planning estimate (₹2,599.52 CPR) for higher-ed lead-gen campaigns on Facebook/Instagram. Not guaranteed performance.',
    defaultShare: 0.25,
    formatSummary: 'Primary text, headline, link description & CTA',
    adFieldLimits: {
      primaryText: {
        label: 'Primary text',
        maxLength: 125,
        required: true,
        multiline: true,
        helpText: 'Recommended mobile-visible feed text (max 125 chars).',
      },
      headline: {
        label: 'Headline',
        maxLength: 40,
        required: true,
        helpText: 'Shown below media creative (max 40 chars).',
      },
      description: {
        label: 'Description',
        maxLength: 30,
        required: true,
        helpText: 'Secondary link caption (max 30 chars).',
      },
      cta: {
        label: 'Call to action',
        maxLength: 25,
        required: true,
      },
    },
  },
  linkedin_ads: {
    key: 'linkedin_ads',
    name: 'LinkedIn Ads',
    category: 'paid',
    illustrativeCprInr: 4177.80,
    cprAssumptionNote:
      'Illustrative planning estimate (₹4,177.80 CPR) reflecting higher B2C/working-professional targeting precision on LinkedIn. Not guaranteed performance.',
    defaultShare: 0.3,
    formatSummary: 'Introductory text, headline, description & CTA',
    adFieldLimits: {
      introText: {
        label: 'Introductory text',
        maxLength: 150,
        required: true,
        multiline: true,
        helpText: 'Above-the-fold Sponsored Content copy (max 150 chars).',
      },
      headline: {
        label: 'Headline',
        maxLength: 70,
        required: true,
        helpText: 'Bold headline beneath creative (max 70 chars).',
      },
      description: {
        label: 'Description',
        maxLength: 100,
        required: true,
        multiline: true,
      },
      cta: {
        label: 'Call to action',
        maxLength: 25,
        required: true,
      },
    },
  },
  google_search: {
    key: 'google_search',
    name: 'Google Search',
    category: 'paid',
    illustrativeCprInr: 3249.40,
    cprAssumptionNote:
      'Illustrative planning estimate (₹3,249.40 CPR) for high-intent degree/event search keywords. Not guaranteed performance.',
    defaultShare: 0.3,
    formatSummary: 'Responsive search headline (≤30), description (≤90), display path & CTA',
    adFieldLimits: {
      headline: {
        label: 'Headline',
        maxLength: 30,
        required: true,
        helpText: 'Strict Google Search ad headline limit: max 30 characters.',
      },
      description: {
        label: 'Description',
        maxLength: 90,
        required: true,
        multiline: true,
        helpText: 'Strict Google Search ad description limit: max 90 characters.',
      },
      displayPath: {
        label: 'Display path',
        maxLength: 15,
        required: true,
        helpText: 'Short URL slug shown beside domain (max 15 chars).',
      },
      cta: {
        label: 'Call to action',
        maxLength: 25,
        required: true,
      },
    },
  },
  retargeting: {
    key: 'retargeting',
    name: 'Retargeting',
    category: 'paid',
    illustrativeCprInr: 1671.12,
    cprAssumptionNote:
      'Illustrative planning estimate (₹1,671.12 CPR) for warm website/program-page visitors. Assumes prior site traffic exists.',
    defaultShare: 0.15,
    formatSummary: 'Short display headline, body & CTA',
    adFieldLimits: {
      headline: {
        label: 'Headline',
        maxLength: 40,
        required: true,
      },
      body: {
        label: 'Body copy',
        maxLength: 125,
        required: true,
        multiline: true,
      },
      cta: {
        label: 'Call to action',
        maxLength: 25,
        required: true,
      },
    },
  },
  organic_social: {
    key: 'organic_social',
    name: 'Organic Social',
    category: 'owned',
    illustrativeCprInr: null,
    cprAssumptionNote:
      'Zero paid media budget (₹0). Excluded from paid CPR division so we never divide by zero or invent guaranteed registrations. Tracked qualitatively as brand/awareness lift.',
    defaultShare: 0,
    formatSummary: 'Social post caption, hashtags & link CTA',
    adFieldLimits: {
      postText: {
        label: 'Post caption',
        maxLength: 280,
        required: true,
        multiline: true,
        helpText: 'Cross-channel friendly length (max 280 chars).',
      },
      hashtags: {
        label: 'Hashtags',
        maxLength: 80,
        required: false,
      },
      cta: {
        label: 'Call to action',
        maxLength: 40,
        required: true,
      },
    },
  },
  email_marketing: {
    key: 'email_marketing',
    name: 'Email Marketing',
    category: 'owned',
    illustrativeCprInr: null,
    cprAssumptionNote:
      'Zero paid media budget (₹0) using existing inquiry lists. Excluded from paid CPR division so we never divide by zero or invent guaranteed registrations.',
    defaultShare: 0,
    formatSummary: 'Subject line, preview text, email body & CTA',
    adFieldLimits: {
      subjectLine: {
        label: 'Subject line',
        maxLength: 60,
        required: true,
        helpText: 'Optimal inbox visibility limit (max 60 chars).',
      },
      previewText: {
        label: 'Preview text',
        maxLength: 90,
        required: true,
        helpText: 'Preheader text shown next to subject line (max 90 chars).',
      },
      body: {
        label: 'Email body',
        maxLength: 600,
        required: true,
        multiline: true,
      },
      cta: {
        label: 'CTA button text',
        maxLength: 30,
        required: true,
      },
    },
  },
};

export const CHANNEL_LIST: ChannelConfig[] = Object.values(CHANNEL_CONFIGS);

export const LANDING_PAGE_LIMITS: Record<string, FieldLimitConfig> = {
  headline: { label: 'Hero headline', maxLength: 90, required: true },
  subheadline: { label: 'Subheadline', maxLength: 160, required: true, multiline: true },
  eventDetails: { label: 'Event details block', maxLength: 240, required: true, multiline: true },
  audienceSummary: { label: 'Who should attend', maxLength: 220, required: true, multiline: true },
  benefits: { label: 'Key benefits (1 per line)', maxLength: 450, required: true, multiline: true },
  body: { label: 'Program & event overview', maxLength: 1200, required: true, multiline: true },
  ctaLabel: { label: 'Registration CTA button', maxLength: 35, required: true },
};

export const EVENT_TYPES = [
  { value: 'webinar', label: 'Webinar' },
  { value: 'open_house', label: 'Open House' },
  { value: 'information_session', label: 'Information Session' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'virtual_tour', label: 'Virtual Campus Tour' },
] as const;

export const TIMEZONES = [
  { value: 'America/New_York', label: 'Eastern Time (ET – America/New_York)' },
  { value: 'America/Chicago', label: 'Central Time (CT – America/Chicago)' },
  { value: 'America/Denver', label: 'Mountain Time (MT – America/Denver)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT – America/Los_Angeles)' },
  { value: 'UTC', label: 'Coordinated Universal Time (UTC)' },
] as const;

export interface ProhibitedRule {
  id: string;
  label: string;
  pattern: RegExp;
  suggestion: string;
}

/**
 * Simple, documented rule-based prohibited claims checker.
 * Limitations: regex/phrase matching cannot catch subtle paraphrasing, sarcasm,
 * or non-English promises. It is a deterministic safety guardrail, NOT perfect AI moderation.
 */
export const PROHIBITED_CLAIM_RULES: ProhibitedRule[] = [
  {
    id: 'guaranteed_admission',
    label: 'Guaranteed admission or acceptance',
    pattern:
      /\b(guarantee[ds]?|assured|certain|promise[ds]?|risk[\s-]*free|surefire|definitely)\s+(?:\w+\s+){0,2}(admission|admittance|acceptance|accepted|admitted|enrollment|spot|seat)\b/i,
    suggestion: 'Use neutral wording such as: "Learn about the admissions process and eligibility criteria."',
  },
  {
    id: 'admission_guarantee_reversed',
    label: 'Admission guarantee claim',
    pattern:
      /\b(admission|acceptance|enrollment)\s+(is|are|will\s+be)?\s*(guarantee[ds]?|assured|100\s*%|certain|automatic)\b/i,
    suggestion: 'Use neutral wording such as: "Discover how applications are reviewed by our admissions team."',
  },
  {
    id: 'hundred_percent_acceptance',
    label: '100% / perfect acceptance or admission rate',
    pattern: /\b(100\s*%|one\s+hundred\s+percent|everyone\s+(?:gets|is)\s+(?:in|accepted|admitted))\s*(?:\w+\s+){0,2}(acceptance|admission|admitted|accepted|approval)?\b/i,
    suggestion: 'Avoid claiming 100% acceptance. Say: "Explore program requirements and application steps."',
  },
  {
    id: 'guaranteed_job_or_career',
    label: 'Guaranteed job, placement, or career outcome',
    pattern:
      /\b(guarantee[ds]?|assured|promise[ds]?|100\s*%|certain|automatic)\s+(?:\w+\s+){0,2}(job|jobs|employment|placement|career|promotion|raise|hiring|hired|offer|offers)\b/i,
    suggestion: 'Use neutral wording such as: "Explore career support services and alumni pathways."',
  },
  {
    id: 'guaranteed_salary_or_roi',
    label: 'Guaranteed salary, income, or financial outcome',
    pattern:
      /\b(guarantee[ds]?|assured|promise[ds]?|100\s*%|certain)\s+(?:\w+\s+){0,2}(salary|pay|income|earnings|roi|return\s+on\s+investment|bonus|scholarship|financial\s+aid)\b/i,
    suggestion: 'Use neutral wording such as: "Review typical program investment and financing options."',
  },
  {
    id: 'no_risk_promise',
    label: 'No-risk / guaranteed outcome claim',
    pattern: /\b(guaranteed\s+outcome[s]?|guaranteed\s+success|promise[ds]?\s+(?:you|your)\s+success|can'?t\s+fail|zero\s+risk)\b/i,
    suggestion: 'Focus on verifiable facts: "Learn how the curriculum supports working professionals."',
  },
];

export const PROHIBITED_CHECKER_LIMITATIONS =
  'Rule-based matching detects common English guarantee phrases (case-insensitive, flexible whitespace/punctuation). It is a transparent guardrail rather than perfect moderation—subtle paraphrasing, implied promises, or claims in images still require human review.';
