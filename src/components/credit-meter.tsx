'use client';

import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

export function CreditMeter({ label, remaining, total, hint, className }: { label: string; remaining: number; total?: number; hint?: string; className?: string }) {
  const safeRemaining = Math.max(0, remaining);
  const pct = total && total > 0 ? (safeRemaining / total) * 100 : safeRemaining > 0 ? 100 : 0;
  return (
    <div className={cn('rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
        <span className="text-sm font-semibold text-slate-900 dark:text-white">
          {safeRemaining}{total !== undefined ? <span className="text-xs font-normal text-slate-500"> / {total}</span> : ''}
        </span>
      </div>
      <Progress value={pct} className="mt-2.5" label={label} />
      {hint ? <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}
