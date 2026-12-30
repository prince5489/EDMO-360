import { formatInr } from '../currency';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  DollarSign,
  FolderKanban,
  Plus,
  Rocket,
  Target,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { ChatBriefAssistant } from '../components/ChatBriefAssistant';
import { Layout } from '../components/Layout';
import { CampaignStatusBadge } from '../components/StatusBadge';
import type { AppConfig, CampaignListItem, EventBrief, ValidationIssue } from '../types';

const EMPTY_BRIEF: EventBrief = {
  institution: 'Connected University',
  eventType: 'webinar',
  program: '',
  eventTitle: '',
  eventDateTime: '2027-02-18T18:00',
  timezone: 'America/New_York',
  targetAudience: '',
  registrationGoal: 150,
  totalBudgetInr: 278520,
};

function formatDateTime(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `${iso} (${tz})`;
  try {
    return `${new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d)} (${tz})`;
  } catch {
    return `${iso} (${tz})`;
  }
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [items, setItems] = useState<CampaignListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [draftBrief, setDraftBrief] = useState<EventBrief>(EMPTY_BRIEF);
  const [creating, setCreating] = useState(false);
  const [formErrors, setFormErrors] = useState<ValidationIssue[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getConfig(), api.listCampaigns()])
      .then(([cfg, list]) => {
        setConfig(cfg);
        setItems(list.campaigns);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
      })
      .finally(() => setLoading(false));
  }, []);

  const totalBudget = items.reduce((sum, item) => sum + item.campaign.brief.totalBudgetInr, 0);
  const totalGoal = items.reduce((sum, item) => sum + item.campaign.brief.registrationGoal, 0);
  const launchedCount = items.filter((item) => item.campaign.status === 'launched').length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setFormErrors([]);
    setCreating(true);
    try {
      const detail = await api.createCampaign({
        ...draftBrief,
        registrationGoal: Number(draftBrief.registrationGoal),
        totalBudgetInr: Number(draftBrief.totalBudgetInr),
      });
      navigate(`/campaigns/${detail.campaign.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setCreateError(err.message);
        if (Array.isArray(err.details)) setFormErrors(err.details);
      } else {
        setCreateError('Unable to create campaign.');
      }
    } finally {
      setCreating(false);
    }
  };

  const fieldError = (name: string) => formErrors.find((e) => e.field === name)?.message;

  return (
    <Layout generatorProvider={config?.generatorProvider}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Campaign Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Plan, review, approve, and simulate enrollment marketing campaigns for Connected
            University.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreate((s) => !s);
            setCreateError(null);
            setFormErrors([]);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-800 cursor-pointer"
        >
          {showCreate ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {showCreate ? 'Close form' : 'Create Campaign'}
        </button>
      </div>

      {/* Persisted summary metrics */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <FolderKanban className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Saved Campaigns
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{loading ? '—' : items.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <DollarSign className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Planned Paid Budgets
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {loading ? '—' : formatInr(totalBudget)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Target className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Combined Reg. Goals
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {loading ? '—' : totalGoal.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Rocket className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Simulated Launches
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{loading ? '—' : launchedCount}</p>
        </div>
      </div>

      {/* Create Campaign form */}
      {showCreate && (
        <section
          aria-labelledby="create-campaign-heading"
          className="mt-6 rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm"
        >
          <h2 id="create-campaign-heading" className="text-lg font-semibold text-slate-900">
            New Event Brief
          </h2>
          <p className="mt-0.5 mb-4 text-xs text-slate-500">
            Save a valid brief to unlock AI-assisted channel recommendations.
          </p>

          <ChatBriefAssistant
            onApplyDraft={(partial) =>
              setDraftBrief((prev) => ({
                ...prev,
                ...partial,
              }))
            }
          />

          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div>
              <label htmlFor="new-event-type" className="block text-xs font-medium text-slate-700">
                Event type *
              </label>
              <select
                id="new-event-type"
                value={draftBrief.eventType}
                onChange={(e) =>
                  setDraftBrief((b) => ({
                    ...b,
                    eventType: e.target.value as EventBrief['eventType'],
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(config?.eventTypes || []).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="new-program" className="block text-xs font-medium text-slate-700">
                Program *
              </label>
              <input
                id="new-program"
                type="text"
                required
                aria-invalid={Boolean(fieldError('program'))}
                value={draftBrief.program}
                onChange={(e) => setDraftBrief((b) => ({ ...b, program: e.target.value }))}
                placeholder="e.g., MS Computer Science"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('program') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('program')}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="new-title" className="block text-xs font-medium text-slate-700">
                Event title *
              </label>
              <input
                id="new-title"
                type="text"
                required
                aria-invalid={Boolean(fieldError('eventTitle'))}
                value={draftBrief.eventTitle}
                onChange={(e) => setDraftBrief((b) => ({ ...b, eventTitle: e.target.value }))}
                placeholder="e.g., Spring MS Computer Science Virtual Open House"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('eventTitle') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('eventTitle')}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-datetime" className="block text-xs font-medium text-slate-700">
                Event date &amp; time *
              </label>
              <input
                id="new-datetime"
                type="datetime-local"
                required
                aria-invalid={Boolean(fieldError('eventDateTime'))}
                value={draftBrief.eventDateTime}
                onChange={(e) => setDraftBrief((b) => ({ ...b, eventDateTime: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('eventDateTime') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('eventDateTime')}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-timezone" className="block text-xs font-medium text-slate-700">
                Time zone *
              </label>
              <select
                id="new-timezone"
                value={draftBrief.timezone}
                onChange={(e) => setDraftBrief((b) => ({ ...b, timezone: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(config?.timezones || []).map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="new-audience" className="block text-xs font-medium text-slate-700">
                Target audience *
              </label>
              <input
                id="new-audience"
                type="text"
                required
                aria-invalid={Boolean(fieldError('targetAudience'))}
                value={draftBrief.targetAudience}
                onChange={(e) => setDraftBrief((b) => ({ ...b, targetAudience: e.target.value }))}
                placeholder="e.g., Career-changing software engineers and STEM graduates"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('targetAudience') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('targetAudience')}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-goal" className="block text-xs font-medium text-slate-700">
                Registration goal (positive integer) *
              </label>
              <input
                id="new-goal"
                type="number"
                min={1}
                step={1}
                required
                aria-invalid={Boolean(fieldError('registrationGoal'))}
                value={draftBrief.registrationGoal}
                onChange={(e) =>
                  setDraftBrief((b) => ({ ...b, registrationGoal: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('registrationGoal') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('registrationGoal')}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-budget" className="block text-xs font-medium text-slate-700">
                Total paid marketing budget (INR) *
              </label>
              <input
                id="new-budget"
                type="number"
                min={0}
                step={0.01}
                required
                aria-invalid={Boolean(fieldError('totalBudgetInr'))}
                value={draftBrief.totalBudgetInr}
                onChange={(e) =>
                  setDraftBrief((b) => ({ ...b, totalBudgetInr: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldError('totalBudgetInr') && (
                <p className="mt-1 text-xs text-rose-700">{fieldError('totalBudgetInr')}</p>
              )}
            </div>

            {createError && (
              <div
                role="alert"
                className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
              >
                {createError}
              </div>
            )}

            <div className="sm:col-span-2 flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
              >
                {creating ? 'Saving brief…' : 'Save Brief & Open Planner'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Campaign list */}
      <section aria-labelledby="campaigns-list-heading" className="mt-8">
        <h2 id="campaigns-list-heading" className="text-base font-semibold text-slate-900">
          Saved Campaigns
        </h2>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div key={n} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No campaigns yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Click “Create Campaign” above to draft your first Connected University event brief.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {items.map(({ campaign, summary }) => (
              <article
                key={campaign.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                        {campaign.brief.program} · {campaign.brief.eventType.replace('_', ' ')}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold text-slate-900">
                        {campaign.brief.eventTitle}
                      </h3>
                    </div>
                    <CampaignStatusBadge status={campaign.status} />
                  </div>

                  <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {formatDateTime(campaign.brief.eventDateTime, campaign.brief.timezone)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                    Audience: {campaign.brief.targetAudience}
                  </p>

                  <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                    <div>
                      <dt className="text-slate-500">Paid Budget</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {formatInr(campaign.brief.totalBudgetInr)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Est. / Goal</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {summary.estimatedTotalRegistrations} / {campaign.brief.registrationGoal}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Assets Approved</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {summary.requiredAssetsCount > 0
                          ? `${summary.approvedAssetsCount} / ${summary.requiredAssetsCount}`
                          : 'Not generated'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-400">ID: {campaign.id}</span>
                  <Link
                    to={`/campaigns/${campaign.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-800 hover:text-indigo-950"
                  >
                    Open planner
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </Layout>
  );
}
