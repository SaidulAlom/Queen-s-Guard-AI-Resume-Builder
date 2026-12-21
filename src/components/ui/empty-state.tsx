import type { ReactNode } from 'react';
import { Card } from './card';
import { cn } from '@/lib/utils';

export function EmptyState({ title, description, action, icon, className }: { title: string; description: string; action?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <Card className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon ? <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8] dark:bg-blue-950">{icon}</div> : null}
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-slate-200 dark:bg-slate-800', className)} />;
}
