import { z } from 'zod';
import {
  CHANNEL_CONFIGS,
  ChannelKey,
  EVENT_TYPES,
  LANDING_PAGE_LIMITS,
} from '../config/channelConfig.js';
import { env } from '../config/env.js';
import {
  AssetType,
  ChannelRecommendation,
  EventBrief,
  RegistrationFormContent,
} from '../types/index.js';
import { computeEstimatedRegistrations } from './validationService.js';

export interface GeneratedAssetPayload {
  title: string;
  content: Record<string, string> | RegistrationFormContent;
  source: 'template' | 'llm';
}

/**
 * Shared interface for offline TemplateGenerator and optional LLMGenerator.
 * Every output still passes strict server-side validation and human approval.
 */
export interface TextGenerator {
  readonly providerName: 'template' | 'llm';
  generateRecommendations(brief: EventBrief): Promise<ChannelRecommendation[]>;
  generateAsset(params: {
    brief: EventBrief;
    planChannels: ChannelRecommendation[];
    type: AssetType;
    channel: ChannelKey | null;
    variantIndex: number;
  }): Promise<GeneratedAssetPayload>;
  parseNaturalLanguageBrief(prompt: string): Promise<Partial<EventBrief>>;
}

function eventTypeLabel(value: EventBrief['eventType']): string {
  return EVENT_TYPES.find((t) => t.value === value)?.label ?? 'Event';
}

function formatReadableDate(eventDateTime: string, timezone: string): string {
  const parsed = new Date(eventDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return `${eventDateTime} (${timezone})`;
  }
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(parsed);
    const shortTz =
      timezone === 'America/New_York'
        ? 'ET'
        : timezone === 'America/Chicago'
          ? 'CT'
          : timezone === 'America/Denver'
            ? 'MT'
            : timezone === 'America/Los_Angeles'
              ? 'PT'
              : timezone;
    return `${formatted} ${shortTz}`;
  } catch {
    return `${eventDateTime} (${timezone})`;
  }
}

function shortDate(eventDateTime: string): string {
  const parsed = new Date(eventDateTime);
  if (Number.isNaN(parsed.getTime())) return eventDateTime.slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(parsed);
  } catch {
    return eventDateTime.slice(0, 10);
  }
}

function clamp(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength - 1).trimEnd();
  // Avoid cutting mid-word when practical
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > Math.floor(maxLength * 0.6)) {
    return sliced.slice(0, lastSpace).replace(/[,:;.\-]+$/, '').trim();
  }
  return sliced;
}

function slugifyProgram(program: string): string {
  return (
    program
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 15) || 'event'
  );
}

/**
 * Mandatory offline TemplateGenerator.
 * Produces event- and program-specific recommendations & copy with zero external API calls.
 */
export class TemplateGenerator implements TextGenerator {
  readonly providerName = 'template' as const;

  async generateRecommendations(brief: EventBrief): Promise<ChannelRecommendation[]> {
    const typeLabel = eventTypeLabel(brief.eventType);
    const totalBudget = Math.max(0, Math.round(brief.totalBudgetInr * 100));
    const dateLabel = shortDate(brief.eventDateTime);

    const paidAllocations: Record<'meta_ads' | 'linkedin_ads' | 'google_search' | 'retargeting', number> = {
      meta_ads: Math.floor((totalBudget * CHANNEL_CONFIGS.meta_ads.defaultShare)),
      linkedin_ads: Math.floor((totalBudget * CHANNEL_CONFIGS.linkedin_ads.defaultShare)),
      google_search: Math.floor((totalBudget * CHANNEL_CONFIGS.google_search.defaultShare)),
      retargeting: 0,
    };

    // Assign remaining paise to retargeting so default paid allocations sum exactly to totalBudget
    const assignedSoFar =
      paidAllocations.meta_ads + paidAllocations.linkedin_ads + paidAllocations.google_search;
    paidAllocations.retargeting = Math.max(0, totalBudget - assignedSoFar);

    const specs: Array<{
      channel: ChannelKey;
      audience: string;
      rationale: string;
      budget: number;
    }> = [
      {
        channel: 'meta_ads',
        audience: `${brief.targetAudience} exploring ${brief.program} options on Facebook & Instagram`,
        rationale: `Builds broad awareness for ${brief.institution}'s ${dateLabel} ${typeLabel.toLowerCase()} with visual storytelling and mobile-friendly lead forms.`,
        budget: paidAllocations.meta_ads / 100,
      },
      {
        channel: 'linkedin_ads',
        audience: `${brief.targetAudience} matched by job function, seniority, and education interests`,
        rationale: `High-precision professional targeting makes LinkedIn ideal for ${brief.program} decision-makers evaluating flexible career-aligned study.`,
        budget: paidAllocations.linkedin_ads / 100,
      },
      {
        channel: 'google_search',
        audience: `Active searchers comparing "${brief.program}" programs and live ${typeLabel.toLowerCase()} events`,
        rationale: `Captures high-intent inquiries from prospects actively researching ${brief.program} admissions timelines before ${dateLabel}.`,
        budget: paidAllocations.google_search / 100,
      },
      {
        channel: 'retargeting',
        audience: `Recent ${brief.institution} program-page visitors who have not yet registered`,
        rationale: `Re-engages warm prospects familiar with ${brief.program} at the lowest illustrative paid CPR to close the gap toward ${brief.registrationGoal} registrations.`,
        budget: paidAllocations.retargeting / 100,
      },
      {
        channel: 'organic_social',
        audience: `University followers, alumni networks, and prospective students on social channels`,
        rationale: `Zero paid spend amplification featuring faculty Q&A teasers and event reminders ahead of the ${dateLabel} ${typeLabel.toLowerCase()}.`,
        budget: 0,
      },
      {
        channel: 'email_marketing',
        audience: `Existing ${brief.institution} inquiry list interested in ${brief.program} or related graduate study`,
        rationale: `Zero paid media cost using consented inquiry contacts; strong fit for driving early RSVPs and reminder sequences without ad spend.`,
        budget: 0,
      },
    ];

    return specs.map((spec) => {
      const cfg = CHANNEL_CONFIGS[spec.channel];
      return {
        channel: spec.channel,
        channelName: cfg.name,
        category: cfg.category,
        targetAudience: spec.audience,
        rationale: spec.rationale,
        selected: true,
        allocatedBudgetInr: spec.budget,
        illustrativeCprInr: cfg.illustrativeCprInr,
        cprAssumptionNote: cfg.cprAssumptionNote,
        estimatedRegistrations: computeEstimatedRegistrations(spec.channel, spec.budget),
      };
    });
  }

  async generateAsset(params: {
    brief: EventBrief;
    planChannels: ChannelRecommendation[];
    type: AssetType;
    channel: ChannelKey | null;
    variantIndex: number;
  }): Promise<GeneratedAssetPayload> {
    const { brief, type, channel, variantIndex } = params;
    const v = Math.abs(variantIndex) % 3;
    const typeLabel = eventTypeLabel(brief.eventType);
    const fullDate = formatReadableDate(brief.eventDateTime, brief.timezone);
    const day = shortDate(brief.eventDateTime);
    const inst = brief.institution;
    const prog = brief.program;
    const aud = brief.targetAudience;

    if (type === 'ad_copy' && channel) {
      const cfg = CHANNEL_CONFIGS[channel];
      const limits = cfg.adFieldLimits;

      if (channel === 'google_search') {
        const variants = [
          {
            headline: clamp(`${prog} ${typeLabel} | ${day}`, limits.headline.maxLength),
            description: clamp(
              `Join ${inst} on ${day} for ${prog} info, curriculum & admissions Q&A. RSVP today.`,
              limits.description.maxLength
            ),
            displayPath: slugifyProgram(prog),
            cta: clamp('Register Now', limits.cta.maxLength),
          },
          {
            headline: clamp(`${inst} ${prog}`, limits.headline.maxLength),
            description: clamp(
              `Built for ${aud}. Explore our ${prog} ${typeLabel.toLowerCase()} on ${day}.`,
              limits.description.maxLength
            ),
            displayPath: 'admissions',
            cta: clamp('Reserve Your Seat', limits.cta.maxLength),
          },
          {
            headline: clamp(`Explore ${prog} – ${day}`, limits.headline.maxLength),
            description: clamp(
              `Meet faculty & learn about the ${prog} admissions process at our live ${typeLabel.toLowerCase()}.`,
              limits.description.maxLength
            ),
            displayPath: 'events',
            cta: clamp('Learn More & RSVP', limits.cta.maxLength),
          },
        ];
        return {
          title: `${cfg.name} Ad Copy`,
          content: variants[v],
          source: 'template',
        };
      }

      if (channel === 'meta_ads') {
        const variants = [
          {
            primaryText: clamp(
              `Considering the ${prog}? Join ${inst}'s live ${typeLabel.toLowerCase()} on ${fullDate} for ${aud}.`,
              limits.primaryText.maxLength
            ),
            headline: clamp(`${prog} ${typeLabel} – ${day}`, limits.headline.maxLength),
            description: clamp(`Hosted by ${inst}`, limits.description.maxLength),
            cta: clamp('Register Now', limits.cta.maxLength),
          },
          {
            primaryText: clamp(
              `Get your ${prog} questions answered live on ${day}. Meet faculty, explore flexible coursework, and learn how to apply.`,
              limits.primaryText.maxLength
            ),
            headline: clamp(`Explore ${prog} Live`, limits.headline.maxLength),
            description: clamp(`Live Q&A on ${day}`, limits.description.maxLength),
            cta: clamp('Save My Spot', limits.cta.maxLength),
          },
          {
            primaryText: clamp(
              `Designed for ${aud}: attend "${brief.eventTitle}" on ${day} and learn about admissions steps.`,
              limits.primaryText.maxLength
            ),
            headline: clamp(`Meet ${inst} Faculty`, limits.headline.maxLength),
            description: clamp(`${typeLabel} • Free RSVP`, limits.description.maxLength),
            cta: clamp('Sign Up', limits.cta.maxLength),
          },
        ];
        return { title: `${cfg.name} Ad Copy`, content: variants[v], source: 'template' };
      }

      if (channel === 'linkedin_ads') {
        const variants = [
          {
            introText: clamp(
              `Designed for ${aud}: join ${inst} on ${fullDate} for "${brief.eventTitle}" and explore the ${prog} curriculum and admissions process.`,
              limits.introText.maxLength
            ),
            headline: clamp(`${prog} ${typeLabel}: Live Session on ${day}`, limits.headline.maxLength),
            description: clamp(
              `Hear from faculty, ask live questions, and review application deadlines for ${prog}.`,
              limits.description.maxLength
            ),
            cta: clamp('Register Now', limits.cta.maxLength),
          },
          {
            introText: clamp(
              `Planning your next academic step? Our ${day} ${typeLabel.toLowerCase()} covers how ${aud} balance the ${prog} with work commitments.`,
              limits.introText.maxLength
            ),
            headline: clamp(`Inside ${inst}'s ${prog} Experience`, limits.headline.maxLength),
            description: clamp(
              `Interactive overview of courses, pacing, tuition options, and admissions review.`,
              limits.description.maxLength
            ),
            cta: clamp('Reserve a Seat', limits.cta.maxLength),
          },
          {
            introText: clamp(
              `Curious how ${inst} structures the ${prog}? Join our admissions advisors on ${day} for a transparent walkthrough and live Q&A.`,
              limits.introText.maxLength
            ),
            headline: clamp(`${brief.eventTitle} | ${day}`, limits.headline.maxLength),
            description: clamp(
              `Connect with faculty and admissions staff before upcoming cohort deadlines.`,
              limits.description.maxLength
            ),
            cta: clamp('Join the Session', limits.cta.maxLength),
          },
        ];
        return { title: `${cfg.name} Ad Copy`, content: variants[v], source: 'template' };
      }

      if (channel === 'retargeting') {
        const variants = [
          {
            headline: clamp(`Still exploring ${prog}?`, limits.headline.maxLength),
            body: clamp(
              `You checked out ${inst}'s ${prog}. Join our live ${typeLabel.toLowerCase()} on ${day} for curriculum details and Q&A.`,
              limits.body.maxLength
            ),
            cta: clamp('Complete RSVP', limits.cta.maxLength),
          },
          {
            headline: clamp(`${day} ${prog} ${typeLabel}`, limits.headline.maxLength),
            body: clamp(
              `Questions about tuition, schedule, or admissions steps? Get clear answers directly from ${inst} faculty.`,
              limits.body.maxLength
            ),
            cta: clamp('Save Your Seat', limits.cta.maxLength),
          },
          {
            headline: clamp(`Don't miss ${brief.eventTitle}`, limits.headline.maxLength),
            body: clamp(
              `Built for ${aud}. Register in under a minute for our ${fullDate} session.`,
              limits.body.maxLength
            ),
            cta: clamp('Register Now', limits.cta.maxLength),
          },
        ];
        return { title: `${cfg.name} Ad Copy`, content: variants[v], source: 'template' };
      }

      if (channel === 'organic_social') {
        const variants = [
          {
            postText: clamp(
              `Interested in the ${prog} at ${inst}? We are hosting "${brief.eventTitle}" on ${fullDate}. Designed for ${aud} — join us for a curriculum overview and live admissions Q&A!`,
              limits.postText.maxLength
            ),
            hashtags: clamp('#ConnectedUniversity #HigherEd #LifelongLearning', limits.hashtags.maxLength),
            cta: clamp('Link in bio to register', limits.cta.maxLength),
          },
          {
            postText: clamp(
              `Mark your calendar for ${day}! Our ${prog} team is answering top questions from ${aud} during a live ${typeLabel.toLowerCase()}. Learn about pacing, faculty support, and application steps.`,
              limits.postText.maxLength
            ),
            hashtags: clamp('#AdmissionsEvent #GraduateStudies #ConnectedU', limits.hashtags.maxLength),
            cta: clamp('Reserve your free spot today', limits.cta.maxLength),
          },
          {
            postText: clamp(
              `Considering graduate study this year? Hear directly from ${inst} faculty and current program advisors at "${brief.eventTitle}" on ${fullDate}.`,
              limits.postText.maxLength
            ),
            hashtags: clamp('#FutureStudents #OnlineLearning #ConnectedUniversity', limits.hashtags.maxLength),
            cta: clamp('RSVP using our event page', limits.cta.maxLength),
          },
        ];
        return { title: `${cfg.name} Post Copy`, content: variants[v], source: 'template' };
      }

      // email_marketing
      const variants = [
        {
          subjectLine: clamp(`You're invited: ${prog} ${typeLabel} (${day})`, limits.subjectLine.maxLength),
          previewText: clamp(
            `Explore ${inst}'s ${prog} curriculum and admissions steps live on ${day}.`,
            limits.previewText.maxLength
          ),
          body: clamp(
            `Hello,\n\nWe invite you to join ${inst} for "${brief.eventTitle}" on ${fullDate}.\n\nThis session is designed for ${aud} who want a clear look at the ${prog} curriculum, flexible scheduling, financing resources, and the admissions review process.\n\nBring your questions for our live Q&A with faculty and admissions advisors.\n\nWe look forward to seeing you there.\n\nWarm regards,\n${inst} Admissions Team`,
            limits.body.maxLength
          ),
          cta: clamp('Register for the Event', limits.cta.maxLength),
        },
        {
          subjectLine: clamp(`Live Q&A on ${day}: ${inst} ${prog}`, limits.subjectLine.maxLength),
          previewText: clamp(
            `Get practical answers on schedule, tuition, and applying for ${prog}.`,
            limits.previewText.maxLength
          ),
          body: clamp(
            `Hello,\n\nWondering how ${prog} fits alongside your current commitments? On ${fullDate}, ${inst} is hosting a live ${typeLabel.toLowerCase()} tailored for ${aud}.\n\nDuring the session, we will walk through core courses, time-to-completion options, and how applications are reviewed.\n\nSeats are free—register today to receive the calendar invite and session link.`,
            limits.body.maxLength
          ),
          cta: clamp('Reserve My Spot', limits.cta.maxLength),
        },
        {
          subjectLine: clamp(`Save the date: ${brief.eventTitle}`, limits.subjectLine.maxLength),
          previewText: clamp(
            `Meet faculty and explore admissions timelines for ${prog}.`,
            limits.previewText.maxLength
          ),
          body: clamp(
            `Hello,\n\nJoin us on ${fullDate} for "${brief.eventTitle}" and discover what makes ${inst}'s ${prog} a strong fit for ${aud}.\n\nAgenda highlights:\n• Program curriculum and learning format\n• Overview of admissions criteria and upcoming deadlines\n• Live Q&A with advisors\n\nRegister online to confirm your attendance.`,
            limits.body.maxLength
          ),
          cta: clamp('Confirm Attendance', limits.cta.maxLength),
        },
      ];
      return { title: `${cfg.name} Draft`, content: variants[v], source: 'template' };
    }

    if (type === 'landing_page') {
      const headlines = [
        clamp(`${brief.eventTitle}`, LANDING_PAGE_LIMITS.headline.maxLength),
        clamp(`Explore the ${prog} at ${inst}`, LANDING_PAGE_LIMITS.headline.maxLength),
        clamp(`Live ${typeLabel}: Discover ${inst}'s ${prog}`, LANDING_PAGE_LIMITS.headline.maxLength),
      ];
      const subheadlines = [
        clamp(
          `Join faculty and admissions advisors on ${fullDate} to explore curriculum structure, scheduling flexibility, and application steps.`,
          LANDING_PAGE_LIMITS.subheadline.maxLength
        ),
        clamp(
          `Tailored for ${aud}. Get transparent answers on coursework, tuition planning, and how our admissions review works.`,
          LANDING_PAGE_LIMITS.subheadline.maxLength
        ),
        clamp(
          `Take the next step with factual insights from ${inst}'s ${prog} team during this interactive ${typeLabel.toLowerCase()}.`,
          LANDING_PAGE_LIMITS.subheadline.maxLength
        ),
      ];

      return {
        title: 'Landing Page Draft',
        source: 'template',
        content: {
          headline: headlines[v],
          subheadline: subheadlines[v],
          eventDetails: clamp(
            `${typeLabel} • ${fullDate} • Hosted by ${inst} (Virtual live session with Q&A)`,
            LANDING_PAGE_LIMITS.eventDetails.maxLength
          ),
          audienceSummary: clamp(
            `Created specifically for ${aud} interested in learning more about the ${prog} before upcoming enrollment deadlines.`,
            LANDING_PAGE_LIMITS.audienceSummary.maxLength
          ),
          benefits: clamp(
            [
              `Walk through the ${prog} curriculum, pacing options, and key faculty perspectives.`,
              `Learn about the admissions process, required materials, and upcoming deadlines.`,
              `Explore tuition planning, financial aid resources, and student support services.`,
              `Ask your questions directly during a live, moderated Q&A segment.`,
            ].join('\n'),
            LANDING_PAGE_LIMITS.benefits.maxLength
          ),
          body: clamp(
            `${inst}'s ${prog} ${typeLabel.toLowerCase()} brings together program leaders and admissions advisors for a focused, practical overview. Whether you are just beginning to compare programs or preparing your application, this session outlines what to expect academically and how the admissions committee reviews candidates. Participation is informational and designed to help you decide whether the ${prog} aligns with your goals.`,
            LANDING_PAGE_LIMITS.body.maxLength
          ),
          ctaLabel: clamp(
            v === 1 ? 'Reserve Your Free Seat' : v === 2 ? 'Save My Spot Now' : 'Register for This Event',
            LANDING_PAGE_LIMITS.ctaLabel.maxLength
          ),
        },
      };
    }

    // registration_form
    const formContent: RegistrationFormContent = {
      title: v === 1 ? `Reserve Your Seat: ${prog} ${typeLabel}` : `Register for ${brief.eventTitle}`,
      subtitle: `${fullDate} • ${inst} (Simulated preview — no real student data is collected or transmitted.)`,
      submitLabel: v === 2 ? 'Complete Simulated Registration' : 'Submit Registration',
      privacyNote: `Your information in this prototype stays inside the browser preview only and is never transmitted to external systems. Submitting does not enroll you or affect admissions decisions.`,
      fields: [
        {
          id: 'full_name',
          name: 'full_name',
          label: 'Full name',
          type: 'text',
          required: true,
          placeholder: 'e.g., Jordan Taylor',
        },
        {
          id: 'email',
          name: 'email',
          label: 'Email address',
          type: 'email',
          required: true,
          placeholder: 'you@example.edu',
        },
        {
          id: 'program_interest',
          name: 'program_interest',
          label: 'Program of interest',
          type: 'select',
          required: true,
          options: [brief.program, 'MS Computer Science', 'MS Data Analytics', 'Undecided / Exploring'],
        },
        {
          id: 'target_term',
          name: 'target_term',
          label: 'Preferred start term',
          type: 'select',
          required: false,
          options: ['Fall 2027', 'Spring 2028', 'Summer 2028', 'Just researching'],
        },
        {
          id: 'email_consent',
          name: 'email_consent',
          label: `Yes, I consent to receive email updates about this ${typeLabel.toLowerCase()} and related ${inst} programs.`,
          type: 'checkbox',
          required: false,
          isConsentField: true,
          defaultChecked: false,
          helpText: 'Optional explicit opt-in required by policy before approving this form.',
        },
      ],
    };

    return {
      title: 'Registration Form Draft',
      content: formContent,
      source: 'template',
    };
  }

  /**
   * Lightweight offline parser that translates natural-language requests into
   * an editable EventBrief draft (stretch feature). Never saves or approves automatically.
   */
  async parseNaturalLanguageBrief(prompt: string): Promise<Partial<EventBrief>> {
    const lower = prompt.toLowerCase();
    const result: Partial<EventBrief> = {
      institution: 'Connected University',
      timezone: 'America/New_York',
    };

    // Event type
    if (/open\s+house/.test(lower)) result.eventType = 'open_house';
    else if (/info(?:rmation)?\s+session/.test(lower)) result.eventType = 'information_session';
    else if (/workshop/.test(lower)) result.eventType = 'workshop';
    else if (/virtual\s+tour|campus\s+tour/.test(lower)) result.eventType = 'virtual_tour';
    else if (/webinar/.test(lower)) result.eventType = 'webinar';

    // Program detection
    const programMatch = prompt.match(
      /\b(Online MBA|Executive MBA|MBA|MS Computer Science|M\.?S\.?\s+in\s+[A-Za-z &]+|MS Data Science|MS Data Analytics|Master of [A-Za-z ]+|BS [A-Za-z ]+|BBA)\b/i
    );
    if (programMatch) {
      result.program = programMatch[1].trim();
    }

    // Accept Indian digit grouping, currency prefixes and suffixes.
    const budgetMatch = prompt.match(/(?:₹|\bINR\b|\bRs\.?|\bbudget(?: of|:)?)[ \t]*([\d,]+(?:\.\d{1,2})?)/i)
      || prompt.match(/([\d,]+(?:\.\d{1,2})?)\s*(?:INR|rupees?|Rs\.?|budget)\b/i);
    if (budgetMatch) {
      const parsed = Number(budgetMatch[1].replace(/,/g, ''));
      if (Number.isFinite(parsed) && parsed >= 0) result.totalBudgetInr = parsed;
    }

    // Registration goal e.g. "200 registrations" or "goal 150"
    const goalMatch =
      prompt.match(/(\d{2,5})\s*(?:registrations?|attendees?|rsvps?|sign-?ups?)/i) ||
      prompt.match(/goal\s*(?:of|:)?\s*(\d{2,5})/i);
    if (goalMatch) {
      const parsed = Number.parseInt(goalMatch[1], 10);
      if (Number.isInteger(parsed) && parsed > 0) result.registrationGoal = parsed;
    }

    // Date extraction e.g. "Jan 14, 2027" or "January 14"
    const months = [
      'january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december',
    ];
    const dateRegex =
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i;
    const dateMatch = prompt.match(dateRegex);
    if (dateMatch) {
      const mPrefix = dateMatch[1].slice(0, 3).toLowerCase();
      const monthIdx = months.findIndex((m) => m.startsWith(mPrefix));
      const day = Number.parseInt(dateMatch[2], 10);
      const year = dateMatch[3] ? Number.parseInt(dateMatch[3], 10) : 2027;
      if (monthIdx >= 0 && day >= 1 && day <= 31) {
        const mm = String(monthIdx + 1).padStart(2, '0');
        const dd = String(day).padStart(2, '0');
        result.eventDateTime = `${year}-${mm}-${dd}T18:00`;
      }
    }

    // Audience extraction e.g. "for working professionals"
    const audienceMatch = prompt.match(/\b(?:for|targeting|aimed at)\s+([^,.]+?)(?:\s+(?:on|with|goal|targeting|at)\b|[.,]|$)/i);
    if (audienceMatch) {
      const candidate = audienceMatch[1].trim();
      if (!/^(?:the|an?|our)?\s*(?:online mba|mba|ms |webinar|open house)/i.test(candidate)) {
        result.targetAudience = candidate;
      }
    }

    if (result.program && result.eventType) {
      result.eventTitle = `Connected University ${result.program} ${eventTypeLabel(result.eventType)}`;
    } else if (result.program) {
      result.eventTitle = `Connected University ${result.program} Event`;
    }

    return result;
  }
}

const llmAdCopySchema = z.record(z.string(), z.string());

/**
 * Optional LLMGenerator conforming to TextGenerator.
 * Uses server-side env vars ONLY; never exposes keys to the frontend.
 * Validates structured JSON output and gracefully falls back to TemplateGenerator
 * if no API key is configured, the provider fails, or output is malformed.
 */
export class LLMGenerator implements TextGenerator {
  readonly providerName = 'llm' as const;
  private readonly fallback = new TemplateGenerator();

  private async callChatJson(systemPrompt: string, userPrompt: string): Promise<unknown | null> {
    if (!env.llmApiKey) return null;
    try {
      const res = await fetch(`${env.llmBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.llmApiKey}`,
        },
        body: JSON.stringify({
          model: env.llmModel,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async generateRecommendations(brief: EventBrief): Promise<ChannelRecommendation[]> {
    // Deterministic channel math always uses TemplateGenerator for transparent CPR estimates.
    return this.fallback.generateRecommendations(brief);
  }

  async generateAsset(params: {
    brief: EventBrief;
    planChannels: ChannelRecommendation[];
    type: AssetType;
    channel: ChannelKey | null;
    variantIndex: number;
  }): Promise<GeneratedAssetPayload> {
    if (!env.llmApiKey || params.type === 'registration_form') {
      return this.fallback.generateAsset(params);
    }

    const fieldLimits =
      params.type === 'landing_page'
        ? LANDING_PAGE_LIMITS
        : params.channel
          ? CHANNEL_CONFIGS[params.channel].adFieldLimits
          : null;
    if (!fieldLimits) return this.fallback.generateAsset(params);

    const limitDesc = Object.entries(fieldLimits)
      .map(([k, v]) => `"${k}": max ${v.maxLength} chars (${v.label})`)
      .join(', ');

    const systemPrompt =
      'You write factual higher-education marketing copy for Connected University. Never promise guaranteed admission, 100% acceptance, guaranteed jobs, or guaranteed salaries. Reply with a flat JSON object whose keys exactly match the requested fields.';
    const userPrompt = `Event brief: ${JSON.stringify(params.brief)}. Asset type: ${params.type}. Channel: ${params.channel ?? 'landing_page'}. Variant: ${params.variantIndex}. Fields: { ${limitDesc} }.`;

    const raw = await this.callChatJson(systemPrompt, userPrompt);
    const parsed = llmAdCopySchema.safeParse(raw);
    if (!parsed.success) {
      return this.fallback.generateAsset(params);
    }

    // Ensure all required keys exist before accepting LLM output
    const hasAllKeys = Object.entries(fieldLimits).every(
      ([k, cfg]) => !cfg.required || (parsed.data[k] && parsed.data[k].trim().length > 0)
    );
    if (!hasAllKeys) {
      return this.fallback.generateAsset(params);
    }

    return {
      title:
        params.type === 'landing_page'
          ? 'Landing Page Draft'
          : `${CHANNEL_CONFIGS[params.channel!].name} Ad Copy`,
      content: parsed.data,
      source: 'llm',
    };
  }

  async parseNaturalLanguageBrief(prompt: string): Promise<Partial<EventBrief>> {
    return this.fallback.parseNaturalLanguageBrief(prompt);
  }
}

export function createTextGenerator(provider: 'template' | 'llm' = env.generatorProvider): TextGenerator {
  if (provider === 'llm' && env.llmApiKey) {
    return new LLMGenerator();
  }
  return new TemplateGenerator();
}
