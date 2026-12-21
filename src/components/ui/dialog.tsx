'use client';

import * as React from 'react';
import { Dialog as RDialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export const Dialog = RDialog.Root;
export const DialogTrigger = RDialog.Trigger;
export const DialogClose = RDialog.Close;

export function DialogContent({
  children,
  className,
  title,
  description,
  hideClose = false,
  ...props
}: RDialog.DialogContentProps & { title?: string; description?: string; hideClose?: boolean }) {
  return (
    <RDialog.Portal>
      <RDialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px]" />
      <RDialog.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 shadow-lg outline-none dark:border-slate-700 dark:bg-slate-900',
          className,
        )}
        {...props}
      >
        {title ? <RDialog.Title className="pr-8 text-lg font-semibold text-slate-900 dark:text-white">{title}</RDialog.Title> : <RDialog.Title className="sr-only">Dialog</RDialog.Title>}
        {description ? <RDialog.Description className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{description}</RDialog.Description> : null}
        <div className={title ? 'mt-4' : ''}>{children}</div>
        {!hideClose ? (
          <RDialog.Close asChild>
            <Button variant="ghost" size="icon" className="absolute right-2 top-2" aria-label="Close dialog">
              <X className="h-4 w-4" />
            </Button>
          </RDialog.Close>
        ) : null}
      </RDialog.Content>
    </RDialog.Portal>
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />;
}
