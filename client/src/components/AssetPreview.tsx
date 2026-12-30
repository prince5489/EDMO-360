import { useState } from 'react';
import { Calendar, CheckCircle2, Globe, Mail, ShieldAlert, Users } from 'lucide-react';
import type { AssetRecord, EventBrief, RegistrationFormContent } from '../types';

function asRecord(content: AssetRecord['content']): Record<string, string> {
  return content as Record<string, string>;
}

function asForm(content: AssetRecord['content']): RegistrationFormContent {
  return content as RegistrationFormContent;
}

export function AssetPreview({
  asset,
  brief,
}: {
  asset: AssetRecord;
  brief: EventBrief;
}) {
  if (asset.type === 'landing_page') {
    const c = asRecord(asset.content);
    const benefits = (c.benefits || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-indigo-950 px-5 py-6 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
            {brief.institution} · Landing Page Preview
          </p>
          <h3 className="mt-1.5 text-xl font-bold leading-snug">{c.headline || 'Headline'}</h3>
          <p className="mt-2 max-w-2xl text-sm text-indigo-100">{c.subheadline}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-indigo-100">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              {c.eventDetails}
            </span>
          </div>
          <div className="mt-5">
            <span className="inline-block rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-950 shadow-sm">
              {c.ctaLabel || 'Register Now'}
            </span>
          </div>
        </div>
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Who Should Attend
            </h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{c.audienceSummary}</p>
            <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Program Overview
            </h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{c.body}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Key Session Benefits
            </h4>
            <ul className="mt-2.5 space-y-2 text-sm text-slate-800">
              {benefits.map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  if (asset.type === 'registration_form') {
    return <InteractiveFormPreview content={asForm(asset.content)} />;
  }

  // Channel-specific ad copy mockups
  const c = asRecord(asset.content);

  if (asset.channel === 'google_search') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
          Google Search Ad Preview
        </p>
        <div className="mt-2 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
              Sponsored
            </span>
            <Globe className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              connected.edu/{c.displayPath || 'events'}
            </span>
          </div>
          <p className="text-lg font-medium text-blue-700 hover:underline">
            {c.headline || 'Search Headline'}
          </p>
          <p className="text-sm text-slate-600">{c.description}</p>
          <p className="pt-1 text-xs font-medium text-indigo-700">CTA: {c.cta}</p>
        </div>
      </div>
    );
  }

  if (asset.channel === 'email_marketing') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <Mail className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          <span className="font-semibold text-slate-800">{c.subjectLine}</span>
        </div>
        <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
          <span className="font-medium">Preview text:</span> {c.previewText}
        </div>
        <div className="space-y-3 p-4">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{c.body}</p>
          <span className="inline-block rounded-lg bg-indigo-900 px-4 py-2 text-xs font-semibold text-white">
            {c.cta}
          </span>
        </div>
      </div>
    );
  }

  // Meta, LinkedIn, Retargeting, Organic Social
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-900 text-xs font-bold text-white">
          CU
        </span>
        <div className="leading-tight">
          <p className="text-xs font-semibold text-slate-900">{brief.institution}</p>
          <p className="text-[11px] text-slate-500">
            {asset.title} · {asset.channel === 'organic_social' ? 'Organic post' : 'Sponsored'}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-800">
        {c.primaryText || c.introText || c.postText || c.body}
      </p>
      {c.hashtags && <p className="mt-1.5 text-xs font-medium text-indigo-600">{c.hashtags}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="min-w-0">
          {c.headline && (
            <p className="truncate text-sm font-semibold text-slate-900">{c.headline}</p>
          )}
          {c.description && <p className="truncate text-xs text-slate-600">{c.description}</p>}
        </div>
        <span className="shrink-0 rounded-md bg-indigo-900 px-3 py-1.5 text-xs font-semibold text-white">
          {c.cta}
        </span>
      </div>
    </div>
  );
}

function InteractiveFormPreview({ content }: { content: RegistrationFormContent }) {
  const [values, setValues] = useState<Record<string, string | boolean>>(() => {
    const initial: Record<string, string | boolean> = {};
    for (const f of content.fields || []) {
      if (f.type === 'checkbox') initial[f.name] = Boolean(f.defaultChecked);
      else initial[f.name] = f.options?.[0] ?? '';
    }
    return initial;
  });
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Explicitly local simulation only — NO network request or data transmission
    setSubmitted(true);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
        <span>
          <strong>Interactive preview only:</strong> Submitting this form does not collect, store,
          or transmit real student data.
        </span>
      </div>

      <h3 className="text-lg font-semibold text-slate-900">{content.title}</h3>
      <p className="mt-1 text-xs text-slate-500">{content.subtitle}</p>

      {submitted ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <p className="font-semibold">Simulated submission received locally</p>
          <p className="mt-1 text-xs text-emerald-800">
            Email consent checked:{' '}
            <strong>
              {content.fields.some((f) => f.isConsentField && values[f.name]) ? 'Yes' : 'No'}
            </strong>
            . Zero data was sent to any backend or external system.
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="mt-3 rounded-md border border-emerald-300 bg-white px-3 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
          >
            Reset preview
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {(content.fields || []).map((field) => {
            const inputId = `preview-${field.id}`;
            if (field.type === 'checkbox') {
              return (
                <div
                  key={field.id}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 ${
                    field.isConsentField
                      ? 'border-indigo-200 bg-indigo-50/50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={Boolean(values[field.name])}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.name]: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-700"
                  />
                  <div>
                    <label htmlFor={inputId} className="text-xs font-medium text-slate-800">
                      {field.label}
                      {field.isConsentField && (
                        <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                          Consent field
                        </span>
                      )}
                    </label>
                    {field.helpText && (
                      <p className="mt-0.5 text-[11px] text-slate-500">{field.helpText}</p>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={field.id}>
                <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
                  {field.label} {field.required && <span className="text-rose-600">*</span>}
                </label>
                {field.type === 'select' ? (
                  <select
                    id={inputId}
                    value={String(values[field.name] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={inputId}
                    type={field.type}
                    required={field.required}
                    placeholder={field.placeholder}
                    value={String(values[field.name] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                )}
              </div>
            );
          })}

          <p className="text-[11px] text-slate-500">{content.privacyNote}</p>

          <button
            type="submit"
            className="w-full rounded-lg bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer"
          >
            {content.submitLabel || 'Submit Registration'}
          </button>
        </form>
      )}
    </div>
  );
}
