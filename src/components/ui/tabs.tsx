'use client';

import * as React from 'react';
import { Tabs as RTabs } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Tabs = RTabs.Root;

export function TabsList({ className, ...props }: React.ComponentPropsWithoutRef<typeof RTabs.List>) {
  return (
    <RTabs.List
      className={cn('inline-flex min-h-11 items-center gap-1 rounded-lg bg-slate-100 p-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200', className)}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentPropsWithoutRef<typeof RTabs.Trigger>) {
  return (
    <RTabs.Trigger
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-xs dark:data-[state=active]:bg-slate-950 dark:data-[state=active]:text-white',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentPropsWithoutRef<typeof RTabs.Content>) {
  return <RTabs.Content className={cn('mt-4 outline-none focus-visible:ring-2 focus-visible:ring-blue-500', className)} {...props} />;
}
