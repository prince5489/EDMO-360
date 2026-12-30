import { formatInr } from '../currency';
import { useEffect, useRef } from 'react';
import { AlertTriangle, Rocket, X } from 'lucide-react';
import type { CampaignDetailPayload } from '../types';

/**
 * Native <dialog> confirmation modal opened with showModal().
 * Uses native Esc dismissal, top layer, backdrop, focus containment, and
 * closedby="any" with a pointer-coordinates fallback for browsers without closedBy.
 */
export function LaunchConfirmDialog({
  open,
  detail,
  launching,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  detail: CampaignDetailPayload;
  launching: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without native closedby="any" (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, []);

  const selectedChannels = detail.campaign.recommendations.filter((r) => r.selected);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="launch-dialog-title"
      onClose={() => {
        if (open) onCancel();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-800">
            <Rocket className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 id="launch-dialog-title" className="text-lg font-semibold text-slate-900">
              Confirm Simulated Launch
            </h1>
            <p className="text-xs text-slate-500">Human approval gate · EDMO 360 prototype</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close confirmation dialog"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 px-6 py-5 text-sm">
        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">This is a simulated launch only.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-900">
              Confirming records an immutable launch snapshot and audit entry in the database. No
              real ads will be published, no money will be spent, no emails will be sent, and no
              real student data will be collected.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Event</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {detail.campaign.brief.eventTitle}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Selected Channels</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{selectedChannels.length}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Paid Budget Allocation</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatInr(detail.summary.selectedPaidBudgetInr)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Approved Assets</dt>
            <dd className="mt-0.5 font-semibold text-emerald-700">
              {detail.summary.approvedAssetsCount} / {detail.summary.requiredAssetsCount} approved
            </dd>
          </div>
        </dl>

        <p className="text-xs text-slate-600">
          Once confirmed, this campaign is locked so the audit snapshot matches exactly what went
          live in the simulation.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          disabled={launching}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={launching}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
        >
          <Rocket className="h-4 w-4" aria-hidden="true" />
          {launching ? 'Launching…' : 'Confirm Simulated Launch'}
        </button>
      </div>
    </dialog>
  );
}
