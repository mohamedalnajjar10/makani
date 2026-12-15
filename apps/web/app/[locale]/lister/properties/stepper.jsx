'use client';

import {CheckIcon} from '@makani/ui/components/icons';

/**
 * Shared 4-step progress stepper used across both `/lister/properties/new` (Step 1)
 * and `/lister/properties/[id]/edit` (Steps 1–4) for a unified, progressive wizard experience.
 * @param {{
 *   currentStep: number,
 *   steps: Array<{number: number, label: string, completed?: boolean}>,
 *   stepOfText: string,
 *   onSelectStep?: (stepNumber: number) => void,
 *   disabled?: boolean,
 * }} props
 */
export function PropertyStepper({currentStep, steps, stepOfText, onSelectStep, disabled = false}) {
  const total = steps.length;
  const percent = Math.round((Math.min(Math.max(currentStep, 1), total) / total) * 100);

  return (
    <div className="grid gap-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-subtle)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="font-semibold text-[var(--primary)]">{stepOfText}</span>
        <span className="font-mono text-[12px] font-semibold text-[var(--muted-foreground)] tabular-nums">
          {percent}%
        </span>
      </div>

      {/* Progress Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]" aria-hidden="true">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
          style={{width: `${percent}%`}}
        />
      </div>

      {/* Step Pills */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map(item => {
          const isActive = item.number === currentStep;
          const isCompleted = Boolean(item.completed) || item.number < currentStep;
          const clickable = Boolean(onSelectStep) && !disabled && !isActive;

          const baseClass =
            'flex w-full items-center gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 text-start text-[13px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';
          const toneClass = isActive
            ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--primary)] shadow-[var(--shadow-subtle)]'
            : isCompleted
              ? 'border-[var(--status-published-border)] bg-[var(--status-published-bg)]/55 font-medium text-[var(--foreground)] hover:border-[var(--primary)]/50'
              : 'border-[var(--border)] bg-[var(--background)]/70 font-medium text-[var(--muted-foreground)] hover:border-[var(--primary)]/40 hover:text-[var(--foreground)]';

          const badgeClass = isActive
            ? 'bg-[var(--primary)] text-white'
            : isCompleted
              ? 'bg-[#16a34a] text-white'
              : 'bg-[var(--muted)] text-[var(--muted-foreground)]';

          const inner = (
            <>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-bold ${badgeClass}`}
              >
                {isCompleted && !isActive ? <CheckIcon size={13} /> : item.number}
              </span>
              <span className="truncate">{item.label}</span>
            </>
          );

          return (
            <li key={item.number}>
              {onSelectStep ? (
                <button
                  type="button"
                  aria-current={isActive ? 'step' : undefined}
                  disabled={!clickable}
                  onClick={() => clickable && onSelectStep(item.number)}
                  className={`${baseClass} ${toneClass} ${clickable ? 'cursor-pointer' : 'cursor-default'} disabled:opacity-100`}
                >
                  {inner}
                </button>
              ) : (
                <div
                  aria-current={isActive ? 'step' : undefined}
                  className={`${baseClass} ${toneClass}`}
                >
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
