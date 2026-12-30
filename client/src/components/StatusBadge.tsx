import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  Rocket,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AssetStatus, CampaignStatus } from '../types';

export function AssetStatusBadge({
  status,
  isStale,
  errorCount,
}: {
  status: AssetStatus;
  isStale?: boolean;
  errorCount?: number;
}) {
  if (isStale) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Stale — Needs re-approval
      </span>
    );
  }
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Approved
      </span>
    );
  }
  if (status === 'needs_changes' || (errorCount && errorCount > 0)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Needs changes{errorCount ? ` (${errorCount})` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
      <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
      Draft
    </span>
  );
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const map: Record<
    CampaignStatus,
    { label: string; className: string; icon: React.ReactNode }
  > = {
    draft: {
      label: 'Brief Draft',
      className: 'border-slate-200 bg-slate-100 text-slate-700',
      icon: <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    recommended: {
      label: 'Plan Pending Approval',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
      icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    plan_approved: {
      label: 'Plan Approved',
      className: 'border-indigo-200 bg-indigo-50 text-indigo-800',
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    assets_in_review: {
      label: 'Assets In Review',
      className: 'border-sky-200 bg-sky-50 text-sky-800',
      icon: <Clock className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    ready_to_launch: {
      label: 'Ready to Launch',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    launched: {
      label: 'Simulated Live',
      className: 'border-indigo-300 bg-indigo-900 text-white',
      icon: <Rocket className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  };
  const info = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${info.className}`}
    >
      {info.icon}
      {info.label}
    </span>
  );
}
