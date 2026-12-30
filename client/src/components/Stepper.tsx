import { Check, Lock } from 'lucide-react';

export type WorkspaceStep = 'brief' | 'plan' | 'assets' | 'launch' | 'audit';

export interface StepItem {
  id: WorkspaceStep;
  label: string;
  subtitle: string;
  completed: boolean;
  locked?: boolean;
  lockedReason?: string;
}

export function Stepper({
  steps,
  activeStep,
  onSelect,
}: {
  steps: StepItem[];
  activeStep: WorkspaceStep;
  onSelect: (step: WorkspaceStep) => void;
}) {
  return (
    <nav aria-label="Campaign workflow progress" className="mb-6">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {steps.map((step, index) => {
          const isCurrent = step.id === activeStep;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={isCurrent ? 'step' : undefined}
                title={step.lockedReason}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                  isCurrent
                    ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600/30'
                    : step.completed
                      ? 'border-emerald-200 bg-white hover:bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    isCurrent
                      ? 'bg-indigo-700 text-white'
                      : step.completed
                        ? 'bg-emerald-600 text-white'
                        : step.locked
                          ? 'bg-slate-100 text-slate-400'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {step.completed && !isCurrent ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : step.locked ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="min-w-0">
                  <span
                    className={`block truncate text-xs font-semibold ${
                      isCurrent ? 'text-indigo-900' : 'text-slate-900'
                    }`}
                  >
                    {step.label}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">{step.subtitle}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
