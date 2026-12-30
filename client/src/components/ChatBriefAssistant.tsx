import { useState } from 'react';
import { MessageSquarePlus, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import type { EventBrief } from '../types';

/**
 * Optional stretch feature: natural-language helper that translates a short
 * prompt into an editable EventBrief draft using the SAME backend validation
 * and approval workflow. Never auto-saves, auto-approves, or launches.
 */
export function ChatBriefAssistant({
  onApplyDraft,
}: {
  onApplyDraft: (draft: Partial<EventBrief>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (prompt.trim().length < 5) {
      setError('Enter a short sentence describing your event.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.parseBriefPrompt(prompt.trim());
      onApplyDraft(res.draftBrief);
      setMessage(res.disclaimer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse brief.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-5 rounded-xl border border-indigo-200 bg-indigo-50/50">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-indigo-950 cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          Quick Brief Assistant (Optional)
          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
            Fills editable draft
          </span>
        </span>
        <span className="text-xs text-indigo-700">{open ? 'Hide' : 'Open'}</span>
      </button>

      {open && (
        <form onSubmit={handleSubmit} className="border-t border-indigo-200 px-4 py-3 space-y-2.5">
          <label htmlFor="nl-brief-prompt" className="block text-xs text-indigo-900">
            Describe your event in plain English (never bypasses validation or approvals):
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="nl-brief-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='e.g., "Plan a webinar for the Online MBA on Jan 14, 2027 for working professionals with ₹3,71,360 budget and 200 registrations"'
              className="flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-900 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Parsing…' : 'Draft brief'}
            </button>
          </div>
          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
          {message && (
            <p role="status" className="text-xs text-indigo-800">
              {message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
