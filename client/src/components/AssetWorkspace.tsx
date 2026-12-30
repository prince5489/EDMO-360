import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppConfig,
  AssetRecord,
  EventBrief,
  FieldLimitConfig,
  FormFieldSchema,
  RegistrationFormContent,
} from '../types';
import { AssetPreview } from './AssetPreview';
import { AssetStatusBadge } from './StatusBadge';

function isFormContent(content: AssetRecord['content']): content is RegistrationFormContent {
  return Array.isArray((content as RegistrationFormContent)?.fields);
}

export function AssetWorkspace({
  assets,
  brief,
  config,
  planApproved,
  launched,
  busyAction,
  onDirtyChange,
  onGenerateAll,
  onSaveAsset,
  onRegenerateAsset,
  onApproveAsset,
}: {
  assets: AssetRecord[];
  brief: EventBrief;
  config: AppConfig;
  planApproved: boolean;
  launched: boolean;
  busyAction: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onGenerateAll: () => void;
  onSaveAsset: (
    assetId: string,
    content: Record<string, string> | RegistrationFormContent
  ) => Promise<void>;
  onRegenerateAsset: (assetId: string) => Promise<void>;
  onApproveAsset: (assetId: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(assets[0]?.id ?? null);
  const [draftMap, setDraftMap] = useState<Record<string, string>>({});
  const [draftForm, setDraftForm] = useState<RegistrationFormContent | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');

  const selectedAsset = assets.find((a) => a.id === selectedId) ?? assets[0] ?? null;

  useEffect(() => {
    if (!selectedAsset && assets.length > 0) {
      setSelectedId(assets[0].id);
    }
  }, [assets, selectedAsset]);

  useEffect(() => {
    if (!selectedAsset) return;
    if (selectedAsset.type === 'registration_form' && isFormContent(selectedAsset.content)) {
      setDraftForm(structuredClone(selectedAsset.content));
      setDraftMap({});
    } else {
      setDraftMap({ ...(selectedAsset.content as Record<string, string>) });
      setDraftForm(null);
    }
  }, [selectedAsset?.id, selectedAsset?.version, selectedAsset?.updatedAt]);

  const fieldLimits: Record<string, FieldLimitConfig> | null = selectedAsset
    ? selectedAsset.type === 'landing_page'
      ? config.landingPageLimits
      : selectedAsset.channel
        ? config.channels.find((c) => c.key === selectedAsset.channel)?.adFieldLimits ?? null
        : null
    : null;

  const currentStale = assets.some((a) => a.isStale);

  const dirty = Boolean(selectedAsset && !currentStale &&
    JSON.stringify(draftForm ?? draftMap) !== JSON.stringify(selectedAsset.content));
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  if (assets.length === 0 || currentStale) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
          <Sparkles className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">
          {planApproved
            ? 'Ready to generate marketing assets'
            : 'Plan approval required before asset generation'}
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
          {planApproved
            ? 'Generate one ad-copy asset per selected channel, a landing-page draft, and a registration-form draft tailored to your brief.'
            : 'EDMO 360 enforces human oversight: you must approve the current marketing plan before generating or regenerating downstream marketing assets.'}
        </p>
        {currentStale && (
          <p className="mx-auto mt-3 max-w-lg rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Previous assets were marked stale because the event brief or plan changed. Re-approve
            the plan, then regenerate fresh assets.
          </p>
        )}
        <button
          type="button"
          onClick={onGenerateAll}
          disabled={!planApproved || busyAction !== null || launched}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {busyAction === 'generate-assets' ? 'Generating assets…' : 'Generate Assets'}
        </button>
      </div>
    );
  }

  const addConsentField = () => {
    if (!draftForm) return;
    const newField: FormFieldSchema = {
      id: `email_consent_${Date.now()}`,
      name: 'email_consent',
      label: `Yes, I consent to receive email updates about this event and related ${brief.institution} programs.`,
      type: 'checkbox',
      required: false,
      isConsentField: true,
      defaultChecked: false,
      helpText: 'Optional explicit opt-in required by policy before approving this form.',
    };
    setDraftForm({ ...draftForm, fields: [...draftForm.fields, newField] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="text-xs text-slate-600">
          <p className="font-semibold text-slate-900">
            Prohibited claims checker active (rule-based guardrail)
          </p>
          <p className="mt-0.5 text-slate-500">{config.prohibitedCheckerLimitations}</p>
        </div>
        {!launched && (
          <button
            type="button"
            onClick={onGenerateAll}
            disabled={!planApproved || busyAction !== null || dirty}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {busyAction === 'generate-assets' ? 'Regenerating set…' : 'Regenerate all assets'}
          </button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left asset list */}
        <aside className="lg:col-span-4 space-y-2" aria-label="Generated campaign assets">
          {assets.map((asset) => {
            const active = selectedAsset?.id === asset.id;
            return (
              <button
                key={asset.id}
                type="button"
                onClick={() => {
                  if (!dirty || active || window.confirm('Discard unsaved asset changes?')) setSelectedId(asset.id);
                }}
                className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{asset.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {asset.type.replace('_', ' ')} · v{asset.version} · {asset.generatorSource}
                    </p>
                  </div>
                </div>
                <div className="mt-2">
                  <AssetStatusBadge
                    status={asset.status}
                    isStale={asset.isStale}
                    errorCount={asset.validationErrors.length}
                  />
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right editor + preview */}
        {selectedAsset && (
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-slate-900">{selectedAsset.title}</h2>
                    <AssetStatusBadge
                      status={selectedAsset.status}
                      isStale={selectedAsset.isStale}
                      errorCount={selectedAsset.validationErrors.length}
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Version {selectedAsset.version} · Plan v{selectedAsset.planVersion} · Source:{' '}
                    {selectedAsset.generatorSource}
                    {selectedAsset.approval && (
                      <>
                        {' '}
                        · Approved by <strong>{selectedAsset.approval.approvedByName}</strong> (
                        {new Date(selectedAsset.approval.approvedAt).toLocaleString()})
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                      viewMode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Edit &amp; Validate
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                      viewMode === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Preview
                  </button>
                </div>
              </div>

              {/* Validation errors banner */}
              {selectedAsset.validationErrors.length > 0 && (
                <div
                  role="alert"
                  className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
                >
                  <p className="flex items-center gap-1.5 font-semibold text-rose-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Server validation failed ({selectedAsset.validationErrors.length}{' '}
                    {selectedAsset.validationErrors.length === 1 ? 'issue' : 'issues'}) — approval
                    blocked
                  </p>
                  <ul className="mt-2 space-y-1.5 list-disc pl-5">
                    {selectedAsset.validationErrors.map((err, i) => (
                      <li key={i}>
                        <span className="font-semibold">{err.field}:</span> {err.message}
                        {err.suggestion && (
                          <span className="block text-rose-800/90 mt-0.5">
                            Suggestion: {err.suggestion}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-5">
                {viewMode === 'preview' ? (
                  <AssetPreview
                    asset={{
                      ...selectedAsset,
                      content:
                        selectedAsset.type === 'registration_form' && draftForm
                          ? draftForm
                          : draftMap,
                    }}
                    brief={brief}
                  />
                ) : selectedAsset.type === 'registration_form' && draftForm ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="rf-title"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Form title
                        </label>
                        <input
                          id="rf-title"
                          disabled={launched}
                          value={draftForm.title}
                          onChange={(e) => setDraftForm({ ...draftForm, title: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="rf-submit"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Submit button label
                        </label>
                        <input
                          id="rf-submit"
                          disabled={launched}
                          value={draftForm.submitLabel}
                          onChange={(e) =>
                            setDraftForm({ ...draftForm, submitLabel: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="rf-subtitle"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Subtitle
                      </label>
                      <input
                        id="rf-subtitle"
                        disabled={launched}
                        value={draftForm.subtitle}
                        onChange={(e) => setDraftForm({ ...draftForm, subtitle: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rf-privacy"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Privacy notice
                      </label>
                      <textarea
                        id="rf-privacy"
                        rows={2}
                        disabled={launched}
                        value={draftForm.privacyNote}
                        onChange={(e) =>
                          setDraftForm({ ...draftForm, privacyNote: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                      />
                    </div>

                    <div className="space-y-2.5 border-t border-slate-200 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                          Form Schema Fields ({draftForm.fields.length})
                        </h3>
                        {!launched && (
                          <button
                            type="button"
                            onClick={addConsentField}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add email-consent checkbox
                          </button>
                        )}
                      </div>

                      {draftForm.fields.map((field, idx) => (
                        <div
                          key={field.id}
                          className={`rounded-lg border p-3 text-xs ${
                            field.isConsentField
                              ? 'border-indigo-200 bg-indigo-50/40'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">
                              {field.name} ({field.type})
                              {field.isConsentField && (
                                <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-800">
                                  Explicit consent field
                                </span>
                              )}
                            </span>
                            {!launched && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftForm({
                                    ...draftForm,
                                    fields: draftForm.fields.filter((_, i) => i !== idx),
                                  })
                                }
                                aria-label={`Remove field ${field.name}`}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Remove
                              </button>
                            )}
                          </div>
                          <input
                            aria-label={`Label for ${field.name}`}
                            disabled={launched}
                            value={field.label}
                            onChange={(e) => {
                              const next = [...draftForm.fields];
                              next[idx] = { ...field, label: e.target.value };
                              setDraftForm({ ...draftForm, fields: next });
                            }}
                            className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                          />
                          {field.type === 'checkbox' && (
                            <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-700">
                              <label className="inline-flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  disabled={launched}
                                  checked={Boolean(field.isConsentField)}
                                  onChange={(e) => {
                                    const next = [...draftForm.fields];
                                    next[idx] = { ...field, isConsentField: e.target.checked };
                                    setDraftForm({ ...draftForm, fields: next });
                                  }}
                                />
                                Marked as consent field
                              </label>
                              <label className="inline-flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  disabled={launched}
                                  checked={Boolean(field.defaultChecked)}
                                  onChange={(e) => {
                                    const next = [...draftForm.fields];
                                    next[idx] = { ...field, defaultChecked: e.target.checked };
                                    setDraftForm({ ...draftForm, fields: next });
                                  }}
                                />
                                Pre-checked by default (must stay unchecked for approval)
                              </label>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-slate-200 pt-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Live Interactive Preview
                      </p>
                      <AssetPreview
                        asset={{ ...selectedAsset, content: draftForm }}
                        brief={brief}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {fieldLimits &&
                      Object.entries(fieldLimits).map(([key, rule]) => {
                        const val = draftMap[key] ?? '';
                        const over = val.length > rule.maxLength;
                        const inputId = `asset-field-${selectedAsset.id}-${key}`;
                        const helpId = `${inputId}-help`;
                        return (
                          <div key={key}>
                            <div className="flex items-baseline justify-between gap-2">
                              <label
                                htmlFor={inputId}
                                className="text-xs font-medium text-slate-700"
                              >
                                {rule.label} {rule.required && <span className="text-rose-600">*</span>}
                              </label>
                              <span
                                className={`text-xs font-mono ${
                                  over ? 'font-bold text-rose-700' : 'text-slate-500'
                                }`}
                              >
                                {val.length} / {rule.maxLength}
                              </span>
                            </div>
                            {rule.multiline ? (
                              <textarea
                                id={inputId}
                                rows={key === 'body' ? 5 : 3}
                                disabled={launched}
                                value={val}
                                aria-invalid={over}
                                aria-describedby={rule.helpText ? helpId : undefined}
                                onChange={(e) =>
                                  setDraftMap((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-50 ${
                                  over ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                                }`}
                              />
                            ) : (
                              <input
                                id={inputId}
                                type="text"
                                disabled={launched}
                                value={val}
                                aria-invalid={over}
                                aria-describedby={rule.helpText ? helpId : undefined}
                                onChange={(e) =>
                                  setDraftMap((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-50 ${
                                  over ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                                }`}
                              />
                            )}
                            {rule.helpText && (
                              <p id={helpId} className="mt-1 text-[11px] text-slate-500">
                                {rule.helpText}
                              </p>
                            )}
                          </div>
                        );
                      })}

                    <div className="border-t border-slate-200 pt-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Live Channel Preview
                      </p>
                      <AssetPreview
                        asset={{ ...selectedAsset, content: draftMap }}
                        brief={brief}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Action bar */}
              {!launched && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 rounded-b-2xl">
                  <p className="text-[11px] text-slate-500">
                     {dirty ? 'Save changes before approving or regenerating this asset.'
                      : 'Editing or regenerating an approved asset requires re-approval.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null || !planApproved || dirty}
                      onClick={() => onRegenerateAsset(selectedAsset.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyAction === `regen:${selectedAsset.id}` ? 'Regenerating…' : 'Regenerate'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null || !dirty}
                      onClick={() =>
                        onSaveAsset(
                          selectedAsset.id,
                          selectedAsset.type === 'registration_form' && draftForm
                            ? draftForm
                            : draftMap
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyAction === `save:${selectedAsset.id}` ? 'Saving…' : 'Save changes'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null || !planApproved || dirty}
                      onClick={() => onApproveAsset(selectedAsset.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyAction === `approve:${selectedAsset.id}`
                        ? 'Approving…'
                        : 'Approve asset'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
