import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium', {
  variants: {
    variant: {
      default: 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200',
      free: 'bg-emerald-50 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300',
      pro: 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-300',
      neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
      warning: 'bg-amber-50 text-[#B45309] dark:bg-amber-950 dark:text-amber-300',
      danger: 'bg-red-50 text-[#B91C1C] dark:bg-red-950 dark:text-red-300',
      outline: 'border border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200',
    },
  },
  defaultVariants: { variant: 'default' },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
