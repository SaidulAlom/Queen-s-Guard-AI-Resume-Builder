'use client';

import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ToastInput {
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error';
}

interface ToastItem extends ToastInput {
  id: string;
}

const ToastContext = createContext<{ toast: (input: ToastInput) => void }>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev.slice(-3), { ...input, id }]);
    const timer = setTimeout(() => dismiss(id), 5500);
    timers.current.set(id, timer);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:items-end" aria-live="polite" aria-atomic="false">
        {items.map((item) => {
          const Icon = item.variant === 'error' ? AlertCircle : item.variant === 'success' ? CheckCircle2 : Info;
          return (
            <div
              key={item.id}
              role={item.variant === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border bg-white p-3.5 shadow-md dark:bg-slate-900',
                item.variant === 'error' ? 'border-red-300 dark:border-red-800' : item.variant === 'success' ? 'border-emerald-300 dark:border-emerald-800' : 'border-slate-200 dark:border-slate-700',
              )}
            >
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', item.variant === 'error' ? 'text-[#B91C1C]' : item.variant === 'success' ? 'text-[#15803D]' : 'text-[#1D4ED8]')} aria-hidden="true" />
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{item.title}</p>
                {item.description ? <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{item.description}</p> : null}
              </div>
              <button type="button" onClick={() => dismiss(item.id)} className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Dismiss notification">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
