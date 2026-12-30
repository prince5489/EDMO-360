import { formatInr } from '../currency';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  History,
  Info,
  Rocket,
  Save,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { AssetWorkspace } from '../components/AssetWorkspace';
import { ChatBriefAssistant } from '../components/ChatBriefAssistant';
import { LaunchConfirmDialog } from '../components/LaunchConfirmDialog';
import { Layout } from '../components/Layout';
import { AssetStatusBadge, CampaignStatusBadge } from '../components/StatusBadge';
import { Stepper, type StepItem, type WorkspaceStep } from '../components/Stepper';
import type {
  AppConfig,
  AuditLogRecord,
  CampaignDetailPayload,
  ChannelKey,
  EventBrief,
  RegistrationFormContent,
  ValidationIssue,
} from '../types';

export function CampaignWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [detail, setDetail] = useState<CampaignDetailPayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [activeStep, setActiveStep] = useState<WorkspaceStep>('brief');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Brief form state
  const [briefForm, setBriefForm] = useState<EventBrief | null>(null);
  const [briefErrors, setBriefErrors] = useState<ValidationIssue[]>([]);

  // Local editable plan state for instant live totals
  const [planDraft, setPlanDraft] = useState<
    Array<{ channel: ChannelKey; selected: boolean; allocatedBudgetInr: number }>
  >([]);
  const [assetDirty, setAssetDirty] = useState(false);
  const [planDirty, setPlanDirty] = useState(false);

  // Launch modal
  const [confirmOpen, setConfirmOpen] = useState(false);

  const syncFromDetail = useCallback((next: CampaignDetailPayload) => {
    setDetail(next);
    setBriefForm(next.campaign.brief);
    setPlanDraft(
      next.campaign.recommendations.map((r) => ({
        channel: r.channel,
        selected: r.selected,
        allocatedBudgetInr: r.allocatedBudgetInr,
      }))
    );
    setPlanDirty(false);
  }, []);

  const refreshAudit = useCallback(async (campaignId: string) => {
    try {
      const res = await api.getAuditLogs(campaignId);
      setAuditLogs(res.logs);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([api.getConfig(), api.getCampaign(id), api.getAuditLogs(id)])
      .then(([cfg, det, aud]) => {
        setConfig(cfg);
        syncFromDetail(det);
        setAuditLogs(aud.logs);
        // Jump straight to the most helpful initial step
        if (det.launch) setActiveStep('launch');
        else if (det.assets.some((a) => !a.isStale)) setActiveStep('assets');
        else if (det.campaign.recommendations.length > 0) setActiveStep('plan');
        else setActiveStep('brief');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load campaign.');
      })
      .finally(() => setLoading(false));
  }, [id, syncFromDetail]);

  const showNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
  };

  const handleActionError = (err: unknown) => {
    setNotice(null);
    if (err instanceof ApiError) {
      setError(err.message);
      if (Array.isArray(err.details)) setBriefErrors(err.details);
    } else if (err instanceof Error) {
      setError(err.message);
    } else {
      setError('Operation failed.');
    }
  };

  // Live plan calculations matching backend formula (no division by zero!)
  const livePlanStats = useMemo(() => {
    if (!detail) return null;
    const draftMap = new Map(planDraft.map((p) => [p.channel, p]));
    let selectedPaidTotal = 0;
    let estimatedTotal = 0;
    let selectedCount = 0;

    const rows = detail.campaign.recommendations.map((rec) => {
      const draft = draftMap.get(rec.channel);
      const selected = draft?.selected ?? rec.selected;
      const budget =
        rec.category === 'owned' ? 0 : Math.max(0, Number(draft?.allocatedBudgetInr ?? rec.allocatedBudgetInr) || 0);
      const est =
        rec.category === 'paid' && rec.illustrativeCprInr && rec.illustrativeCprInr > 0
          ? Math.floor(Math.round(budget * 100) / Math.round(rec.illustrativeCprInr * 100))
          : 0;
      if (selected) {
        selectedCount += 1;
        if (rec.category === 'paid') selectedPaidTotal += budget;
        estimatedTotal += est;
      }
      return { ...rec, selected, allocatedBudgetInr: budget, estimatedRegistrations: est };
    });

    const totalBudget = detail.campaign.brief.totalBudgetInr;
    const remaining = Math.round((totalBudget - selectedPaidTotal) * 100) / 100;
    const goal = detail.campaign.brief.registrationGoal;
    const progress = goal > 0 ? Math.min(100, Math.round((estimatedTotal / goal) * 100)) : 0;
    const overBudget = selectedPaidTotal > totalBudget + 0.001;

    return { rows, selectedCount, selectedPaidTotal, remaining, estimatedTotal, progress, overBudget };
  }, [detail, planDraft]);

  const handleSaveBrief = async (e: React.FormEvent) => {
    if (!id || !briefForm) return;
    e.preventDefault();
    setBriefErrors([]);
    setBusyAction('save-brief');
    try {
      const next = await api.updateBrief(id, {
        ...briefForm,
        registrationGoal: Number(briefForm.registrationGoal),
        totalBudgetInr: Number(briefForm.totalBudgetInr),
      });
      syncFromDetail(next);
      await refreshAudit(id);
      showNotice(
        next.campaign.lastInvalidationReason
          ? 'Brief updated. Previous approval was revoked and downstream assets were marked stale.'
          : 'Event brief saved.'
      );
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateRecs = async () => {
    if (!id) return;
    if (briefDirty) {
      handleActionError(new Error('Save brief changes before generating recommendations.'));
      return;
    }
    setBusyAction('generate-recs');
    try {
      const next = await api.generateRecommendations(id);
      syncFromDetail(next);
      await refreshAudit(id);
      setActiveStep('plan');
      showNotice('Generated 6 channel recommendations with illustrative planning CPR estimates.');
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePlan = async () => {
    if (!id) return;
    setBusyAction('save-plan');
    try {
      const next = await api.updatePlan(id, planDraft);
      syncFromDetail(next);
      await refreshAudit(id);
      showNotice(
        next.campaign.lastInvalidationReason
          ? 'Plan updated. Previous approval was invalidated — re-approve the updated plan.'
          : 'Plan selections and budget allocations saved.'
      );
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApprovePlan = async () => {
    if (!id) return;
    setBusyAction('approve-plan');
    try {
      // Save any unsaved local plan edits first so backend validates exact visible numbers
      if (planDirty) {
        syncFromDetail(await api.updatePlan(id, planDraft));
      }
      const next = await api.approvePlan(id);
      syncFromDetail(next);
      await refreshAudit(id);
      showNotice(`Marketing plan v${next.campaign.planVersion} approved! Asset generation is now unlocked.`);
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateAssets = async () => {
    if (!id) return;
    setBusyAction('generate-assets');
    try {
      const next = await api.generateAssets(id);
      syncFromDetail(next);
      await refreshAudit(id);
      setActiveStep('assets');
      showNotice(`Generated ${next.assets.length} marketing assets from the approved plan.`);
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAsset = async (
    assetId: string,
    content: Record<string, string> | RegistrationFormContent
  ) => {
    if (!id) return;
    setBusyAction(`save:${assetId}`);
    try {
      const next = await api.updateAsset(id, assetId, content);
      syncFromDetail(next);
      await refreshAudit(id);
      const updated = next.assets.find((a) => a.id === assetId);
      if (updated && updated.validationErrors.length > 0) {
        setError(
          `Saved "${updated.title}", but ${updated.validationErrors.length} validation issue(s) must be fixed before approval.`
        );
      } else {
        showNotice(`Saved "${updated?.title ?? 'asset'}" (v${updated?.version}). Re-approval required.`);
      }
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateAsset = async (assetId: string) => {
    if (!id) return;
    setBusyAction(`regen:${assetId}`);
    try {
      const next = await api.regenerateAsset(id, assetId);
      syncFromDetail(next);
      await refreshAudit(id);
      const updated = next.assets.find((a) => a.id === assetId);
      showNotice(`Regenerated "${updated?.title ?? 'asset'}" (v${updated?.version}). Review and approve again.`);
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveAsset = async (assetId: string) => {
    if (!id) return;
    setBusyAction(`approve:${assetId}`);
    try {
      const next = await api.approveAsset(id, assetId);
      syncFromDetail(next);
      await refreshAudit(id);
      const updated = next.assets.find((a) => a.id === assetId);
      showNotice(`Approved "${updated?.title ?? 'asset'}" (v${updated?.version}).`);
    } catch (err) {
      // Refresh so backend-updated validation status appears immediately
      if (id) {
        const refreshed = await api.getCampaign(id).catch(() => null);
        if (refreshed) syncFromDetail(refreshed);
        await refreshAudit(id);
      }
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmLaunch = async () => {
    if (!id || !detail) return;
    setBusyAction('launch');
    try {
      const key = `launch:${id}:v${detail.campaign.planVersion}`;
      const next = await api.launchCampaign(id, true, key);
      syncFromDetail(next);
      await refreshAudit(id);
      setConfirmOpen(false);
      setActiveStep('launch');
      showNotice('Simulated launch confirmed and recorded with audit history.');
    } catch (err) {
      setConfirmOpen(false);
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  };

  if (loading || !config || !detail || !briefForm || !livePlanStats) {
    return (
      <Layout generatorProvider={config?.generatorProvider}>
        {error ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            <p className="font-semibold">{error}</p>
            <Link to="/" className="mt-3 inline-block text-indigo-800 underline">
              Back to dashboard
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-16 animate-pulse rounded-xl bg-white border border-slate-200" />
            <div className="h-72 animate-pulse rounded-2xl bg-white border border-slate-200" />
          </div>
        )}
      </Layout>
    );
  }

  const briefDirty = JSON.stringify(briefForm) !== JSON.stringify(detail.campaign.brief);
  const launched = Boolean(detail.launch);
  const planApproved = Boolean(
    detail.campaign.planApproval &&
      detail.campaign.planApproval.version === detail.campaign.planVersion
  );

  const steps: StepItem[] = [
    {
      id: 'brief',
      label: 'Event Brief',
      subtitle: `v${detail.campaign.briefVersion}`,
      completed: detail.campaign.recommendations.length > 0,
    },
    {
      id: 'plan',
      label: 'Plan & Approval',
      subtitle: planApproved ? `Approved v${detail.campaign.planVersion}` : 'Pending approval',
      completed: planApproved,
    },
    {
      id: 'assets',
      label: 'Assets & Review',
      subtitle:
        detail.summary.requiredAssetsCount > 0
          ? `${detail.summary.approvedAssetsCount}/${detail.summary.requiredAssetsCount} approved`
          : 'Locked until approved',
      completed:
        detail.summary.requiredAssetsCount > 0 &&
        detail.summary.approvedAssetsCount === detail.summary.requiredAssetsCount &&
        detail.summary.invalidAssetsCount === 0,
      locked: !planApproved && detail.assets.length === 0,
      lockedReason: !planApproved ? 'Approve the marketing plan first.' : undefined,
    },
    {
      id: 'launch',
      label: launched ? 'Launch Results' : 'Launch Review',
      subtitle: launched
        ? 'Simulated Live'
        : detail.launchReadiness.canLaunch
          ? 'Ready to confirm'
          : `${detail.launchReadiness.blockers.length} blocker(s)`,
      completed: launched,
      locked: !launched && !detail.launchReadiness.canLaunch,
    },
    {
      id: 'audit',
      label: 'Audit History',
      subtitle: `${auditLogs.length} events`,
      completed: auditLogs.length > 0,
    },
  ];

  const briefError = (field: string) => briefErrors.find((e) => e.field === field)?.message;

  return (
    <Layout generatorProvider={config.generatorProvider}>
      {/* Campaign header */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-800 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All campaigns
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {detail.campaign.brief.eventTitle}
            </h1>
            <CampaignStatusBadge status={detail.campaign.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {detail.campaign.brief.institution} · {detail.campaign.brief.program} · Goal:{' '}
            {detail.campaign.brief.registrationGoal} registrations · Budget:
            {formatInr(detail.campaign.brief.totalBudgetInr)}
          </p>
        </div>
      </div>

      <Stepper steps={steps} activeStep={activeStep} onSelect={(step) => {
        if (busyAction || step === activeStep) return;
        if (briefDirty || planDirty || assetDirty) {
          if (!window.confirm('Discard unsaved changes and switch steps?')) return;
          syncFromDetail(detail);
          setBriefErrors([]);
        }
        setActiveStep(step);
      }} />

      {/* Live status feedback */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <span className="flex items-center gap-2">
            <XCircle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-medium text-rose-800 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {detail.campaign.lastInvalidationReason && !planApproved && !launched && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">Previous approval invalidated</p>
            <p className="mt-0.5">
              {detail.campaign.lastInvalidationReason}. Downstream assets were marked stale and
              must be regenerated after you approve the updated plan.
            </p>
          </div>
        </div>
      )}

      {/* STEP 1: BRIEF */}
      {activeStep === 'brief' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Event Brief</h2>
              <p className="text-xs text-slate-500">
                Editing the brief after approval invalidates the old plan approval and downstream
                assets.
              </p>
            </div>
            {!launched && (
              <button
                type="button"
                onClick={handleGenerateRecs}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {busyAction === 'generate-recs'
                  ? 'Generating…'
                  : detail.campaign.recommendations.length > 0
                    ? 'Regenerate Recommendations'
                    : 'Generate Recommendations'}
              </button>
            )}
          </div>

          {!launched && (
            <ChatBriefAssistant
              onApplyDraft={(partial) => setBriefForm((prev) => (prev ? { ...prev, ...partial } : prev))}
            />
          )}

          <form onSubmit={handleSaveBrief} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div>
              <label htmlFor="brief-inst" className="block text-xs font-medium text-slate-700">
                Institution *
              </label>
              <input
                id="brief-inst"
                disabled={launched}
                value={briefForm.institution}
                onChange={(e) => setBriefForm({ ...briefForm, institution: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="brief-type" className="block text-xs font-medium text-slate-700">
                Event type *
              </label>
              <select
                id="brief-type"
                disabled={launched}
                value={briefForm.eventType}
                onChange={(e) =>
                  setBriefForm({
                    ...briefForm,
                    eventType: e.target.value as EventBrief['eventType'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              >
                {config.eventTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="brief-program" className="block text-xs font-medium text-slate-700">
                Program *
              </label>
              <input
                id="brief-program"
                disabled={launched}
                aria-invalid={Boolean(briefError('program'))}
                value={briefForm.program}
                onChange={(e) => setBriefForm({ ...briefForm, program: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
              {briefError('program') && (
                <p className="mt-1 text-xs text-rose-700">{briefError('program')}</p>
              )}
            </div>

            <div>
              <label htmlFor="brief-title" className="block text-xs font-medium text-slate-700">
                Event title *
              </label>
              <input
                id="brief-title"
                disabled={launched}
                aria-invalid={Boolean(briefError('eventTitle'))}
                value={briefForm.eventTitle}
                onChange={(e) => setBriefForm({ ...briefForm, eventTitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
              {briefError('eventTitle') && (
                <p className="mt-1 text-xs text-rose-700">{briefError('eventTitle')}</p>
              )}
            </div>

            <div>
              <label htmlFor="brief-dt" className="block text-xs font-medium text-slate-700">
                Event date &amp; time *
              </label>
              <input
                id="brief-dt"
                type="datetime-local"
                disabled={launched}
                value={briefForm.eventDateTime}
                onChange={(e) => setBriefForm({ ...briefForm, eventDateTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="brief-tz" className="block text-xs font-medium text-slate-700">
                Time zone *
              </label>
              <select
                id="brief-tz"
                disabled={launched}
                value={briefForm.timezone}
                onChange={(e) => setBriefForm({ ...briefForm, timezone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              >
                {config.timezones.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="brief-audience" className="block text-xs font-medium text-slate-700">
                Target audience *
              </label>
              <input
                id="brief-audience"
                disabled={launched}
                value={briefForm.targetAudience}
                onChange={(e) => setBriefForm({ ...briefForm, targetAudience: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="brief-goal" className="block text-xs font-medium text-slate-700">
                Registration goal (positive integer) *
              </label>
              <input
                id="brief-goal"
                type="number"
                min={1}
                step={1}
                disabled={launched}
                value={briefForm.registrationGoal}
                onChange={(e) =>
                  setBriefForm({ ...briefForm, registrationGoal: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
              {briefError('registrationGoal') && (
                <p className="mt-1 text-xs text-rose-700">{briefError('registrationGoal')}</p>
              )}
            </div>

            <div>
              <label htmlFor="brief-budget" className="block text-xs font-medium text-slate-700">
                Total paid marketing budget (INR) *
              </label>
              <input
                id="brief-budget"
                type="number"
                min={0}
                step={0.01}
                disabled={launched}
                value={briefForm.totalBudgetInr}
                onChange={(e) =>
                  setBriefForm({ ...briefForm, totalBudgetInr: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
              {briefError('totalBudgetInr') && (
                <p className="mt-1 text-xs text-rose-700">{briefError('totalBudgetInr')}</p>
              )}
            </div>

            {!launched && (
              <div className="sm:col-span-2 flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {busyAction === 'save-brief' ? 'Saving…' : 'Save brief changes'}
                </button>
              </div>
            )}
          </form>
        </section>
      )}

      {/* STEP 2: RECOMMENDATIONS & PLAN APPROVAL */}
      {activeStep === 'plan' && (
        <section className="space-y-5">
          {detail.campaign.recommendations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm font-medium text-slate-900">
                No channel recommendations generated yet.
              </p>
              <button
                type="button"
                onClick={handleGenerateRecs}
                disabled={busyAction !== null || launched}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Generate Recommendations
              </button>
            </div>
          ) : (
            <>
              {/* Live budget & goal summary */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Selected Paid Budget</p>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      livePlanStats.overBudget ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {formatInr(livePlanStats.selectedPaidTotal)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    of {formatInr(detail.campaign.brief.totalBudgetInr)} total
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Remaining Paid Budget</p>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      livePlanStats.remaining < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatInr(livePlanStats.remaining)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {livePlanStats.overBudget ? 'Over budget — approval blocked' : 'Within limit'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Est. Paid Registrations</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {livePlanStats.estimatedTotal}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Illustrative estimate · Goal: {detail.campaign.brief.registrationGoal}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Progress vs. Goal</p>
                  <p className="mt-1 text-2xl font-bold text-indigo-900">
                    {livePlanStats.progress}%
                  </p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-700 transition-all"
                      style={{ width: `${livePlanStats.progress}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
                <p>
                  <strong>Planning estimates only (fictional data):</strong> Paid channel estimates
                  use <code className="font-mono">floor(allocated budget / illustrative CPR)</code>.
                  Zero-cost owned channels (Organic Social, Email Marketing) are excluded from paid
                  CPR division so we never divide by zero or invent guaranteed registrations.
                </p>
              </div>

              {/* Channel table */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-sm">
                    <caption className="visually-hidden">
                      Recommended marketing channels and budget allocations
                    </caption>
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th scope="col" className="px-4 py-3 w-12">
                          Use
                        </th>
                        <th scope="col" className="px-4 py-3">
                          Channel &amp; Rationale
                        </th>
                        <th scope="col" className="px-4 py-3 w-40">
                          Budget (INR)
                        </th>
                        <th scope="col" className="px-4 py-3 w-36">
                          Est. CPR
                        </th>
                        <th scope="col" className="px-4 py-3 w-32 text-right">
                          Est. Regs
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {livePlanStats.rows.map((rec) => {
                        const budgetId = `budget-${rec.channel}`;
                        return (
                          <tr
                            key={rec.channel}
                            className={rec.selected ? 'bg-white' : 'bg-slate-50/70 opacity-65'}
                          >
                            <td className="px-4 py-4 align-top">
                              <input
                                type="checkbox"
                                aria-label={`Select ${rec.channelName}`}
                                disabled={launched}
                                checked={rec.selected}
                                onChange={(e) => {
                                  setPlanDraft((prev) =>
                                    prev.map((p) =>
                                      p.channel === rec.channel
                                        ? { ...p, selected: e.target.checked }
                                        : p
                                    )
                                  );
                                  setPlanDirty(true);
                                }}
                                className="h-4 w-4 rounded border-slate-300 accent-indigo-700"
                              />
                            </td>
                            <td className="px-4 py-4 align-top">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-900">
                                  {rec.channelName}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                    rec.category === 'paid'
                                      ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {rec.category === 'paid' ? 'Paid Media' : 'Owned · ₹0 Paid'}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-600">{rec.rationale}</p>
                              <p className="mt-1 text-[11px] text-slate-500">
                                <strong>Audience:</strong> {rec.targetAudience}
                              </p>
                              <p className="mt-1 text-[11px] text-slate-400">
                                {rec.cprAssumptionNote}
                              </p>
                            </td>
                            <td className="px-4 py-4 align-top">
                              {rec.category === 'owned' ? (
                                <span className="inline-block rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                                  ₹0 (Owned)
                                </span>
                              ) : (
                                <>
                                  <label htmlFor={budgetId} className="visually-hidden">
                                    {rec.channelName} budget in INR
                                  </label>
                                  <input
                                    id={budgetId}
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    disabled={launched || !rec.selected}
                                    value={rec.allocatedBudgetInr}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setPlanDraft((prev) =>
                                        prev.map((p) =>
                                          p.channel === rec.channel
                                            ? {
                                                ...p,
                                                allocatedBudgetInr:
                                                  Number.isFinite(val) && val >= 0 ? val : 0,
                                              }
                                            : p
                                        )
                                      );
                                      setPlanDirty(true);
                                    }}
                                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium text-slate-900 disabled:bg-slate-100"
                                  />
                                </>
                              )}
                            </td>
                            <td className="px-4 py-4 align-top text-xs text-slate-700">
                              {rec.illustrativeCprInr !== null ? (
                                <>
                                  <span className="font-semibold">{formatInr(rec.illustrativeCprInr)}</span>
                                  <span className="block text-[10px] text-slate-400">
                                    Illustrative
                                  </span>
                                </>
                              ) : (
                                <span className="text-slate-500">N/A (no division by zero)</span>
                              )}
                            </td>
                            <td className="px-4 py-4 align-top text-right font-semibold text-slate-900">
                              {rec.category === 'owned' ? (
                                <span className="text-xs font-medium text-slate-500">
                                  Organic lift
                                </span>
                              ) : (
                                rec.estimatedRegistrations
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Approval bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4">
                  <div className="text-xs text-slate-600">
                    {planApproved && !planDirty ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Plan v{detail.campaign.planVersion} approved by{' '}
                        {detail.campaign.planApproval?.approvedByName} (
                        {new Date(detail.campaign.planApproval!.approvedAt).toLocaleString()})
                      </span>
                    ) : planDirty ? (
                      <span className="font-medium text-amber-800">
                        Unsaved plan edits — saving or re-approving will invalidate any prior
                        approval.
                      </span>
                    ) : (
                      <span>
                        Plan v{detail.campaign.planVersion} is awaiting explicit human approval.
                      </span>
                    )}
                  </div>

                  {!launched && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSavePlan}
                        disabled={busyAction !== null || !planDirty}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        Save changes
                      </button>
                      <button
                        type="button"
                        onClick={handleApprovePlan}
                        disabled={
                          busyAction !== null ||
                          livePlanStats.overBudget ||
                          livePlanStats.selectedCount === 0
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {busyAction === 'approve-plan' ? 'Approving…' : 'Approve Marketing Plan'}
                      </button>
                      {planApproved && !planDirty && (
                        <button
                          type="button"
                          onClick={handleGenerateAssets}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                          Generate Assets
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* STEP 3: ASSETS */}
      {activeStep === 'assets' && (
        <AssetWorkspace
          onDirtyChange={setAssetDirty}
          assets={detail.assets}
          brief={detail.campaign.brief}
          config={config}
          planApproved={planApproved}
          launched={launched}
          busyAction={busyAction}
          onGenerateAll={handleGenerateAssets}
          onSaveAsset={handleSaveAsset}
          onRegenerateAsset={handleRegenerateAsset}
          onApproveAsset={handleApproveAsset}
        />
      )}

      {/* STEP 4: LAUNCH REVIEW & SIMULATED RESULTS */}
      {activeStep === 'launch' && (
        <section className="space-y-5">
          {detail.launch ? (
            <div className="rounded-2xl border border-indigo-300 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-900 text-white">
                    <Rocket className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                      Simulated Launch Complete · Record #{detail.launch.id}
                    </p>
                    <h2 className="text-xl font-bold text-slate-900">
                      {detail.launch.eventSnapshot.eventTitle}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Confirmed by {detail.launch.launchedByName} ({detail.launch.launchedByEmail})
                      on {new Date(detail.launch.launchedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-indigo-900 px-3 py-1 text-xs font-semibold text-white">
                  Status: {detail.launch.status}
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <strong>Disclaimer:</strong> {detail.launch.simulationDisclaimer}
              </div>

              <dl className="mt-5 grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <dt className="text-slate-500">Plan Version</dt>
                  <dd className="mt-0.5 text-lg font-bold text-slate-900">
                    v{detail.launch.planVersion}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <dt className="text-slate-500">Active Channels</dt>
                  <dd className="mt-0.5 text-lg font-bold text-slate-900">
                    {detail.launch.selectedChannels.length}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <dt className="text-slate-500">Paid Budget</dt>
                  <dd className="mt-0.5 text-lg font-bold text-slate-900">
                    {formatInr(detail.launch.totalAllocatedBudgetInr)}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <dt className="text-slate-500">Est. Registrations</dt>
                  <dd className="mt-0.5 text-lg font-bold text-indigo-900">
                    {detail.launch.estimatedRegistrations} /{' '}
                    {detail.launch.eventSnapshot.registrationGoal}
                  </dd>
                </div>
              </dl>

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Selected Channels</h3>
                  <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {detail.launch.selectedChannels.map((ch) => (
                      <li
                        key={ch.channel}
                        className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-medium text-slate-900">{ch.channelName}</span>
                        <span className="text-slate-600">
                          {formatInr(ch.allocatedBudgetInr)} ·{' '}
                          {ch.category === 'owned' ? 'Owned' : `Est. ${ch.estimatedRegistrations}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Approved Assets Snapshot
                  </h3>
                  <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {detail.launch.assetsSnapshot.map((a) => (
                      <li
                        key={a.assetId}
                        className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-medium text-slate-900">
                          {a.title}{' '}
                          <span className="text-slate-400">(v{a.version})</span>
                        </span>
                        <span className="text-emerald-700 font-medium">
                          Approved · {a.approvedByEmail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Launch Readiness Review
                  </h2>
                  <p className="text-xs text-slate-500">
                    All server-side checks, plan approval, and individual asset approvals are
                    re-verified before simulated launch.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!detail.launchReadiness.canLaunch || busyAction !== null}
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Rocket className="h-4 w-4" aria-hidden="true" />
                  Launch Simulated Campaign
                </button>
              </div>

              {detail.launchReadiness.canLaunch ? (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>
                    All launch gates passed! Plan v{detail.campaign.planVersion} and all{' '}
                    {detail.summary.requiredAssetsCount} required assets are approved and valid.
                  </span>
                </div>
              ) : (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
                >
                  <p className="font-semibold">Launch blocked by server gates:</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                    {detail.launchReadiness.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Approved Plan Summary</h3>
                  <dl className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Selected channels</dt>
                      <dd className="font-semibold">{detail.summary.selectedChannelCount}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Allocated paid budget</dt>
                      <dd className="font-semibold">
                        {formatInr(detail.summary.selectedPaidBudgetInr)} /
                        {formatInr(detail.campaign.brief.totalBudgetInr)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Estimated registrations</dt>
                      <dd className="font-semibold">
                        {detail.summary.estimatedTotalRegistrations} vs. goal{' '}
                        {detail.campaign.brief.registrationGoal}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Required Assets Checklist</h3>
                  <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {detail.assets.length === 0 ? (
                      <li className="px-4 py-3 text-xs text-slate-500">No assets generated yet.</li>
                    ) : (
                      detail.assets.map((asset) => (
                        <li
                          key={asset.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
                        >
                          <span className="font-medium text-slate-900">
                            {asset.title} (v{asset.version})
                          </span>
                          <AssetStatusBadge
                            status={asset.status}
                            isStale={asset.isStale}
                            errorCount={asset.validationErrors.length}
                          />
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 5: AUDIT HISTORY */}
      {activeStep === 'audit' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2.5">
              <History className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Audit History</h2>
                <p className="text-xs text-slate-500">
                  Append-only log generated exclusively by the backend. Read-only in the client.
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {auditLogs.length} entries
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <caption className="visually-hidden">Campaign audit trail</caption>
              <thead className="border-b border-slate-200 bg-slate-50 uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2.5">
                    Timestamp
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    User &amp; Role
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Action
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Entity
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Summary
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span className="font-medium text-slate-900">{log.actorName}</span>
                      <span className="block text-[11px] text-slate-500">
                        {log.actorEmail} ({log.actorRole})
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-indigo-900">
                        {log.action}
                      </code>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                      {log.entityType}
                      {log.version ? ` v${log.version}` : ''}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <LaunchConfirmDialog
        open={confirmOpen}
        detail={detail}
        launching={busyAction === 'launch'}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmLaunch}
      />
    </Layout>
  );
}
