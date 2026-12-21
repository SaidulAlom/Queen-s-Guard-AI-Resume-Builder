'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import React from 'react';
import { WifiOff } from 'lucide-react';
import { ToastProvider } from '@/components/ui/toast';

function OfflineBanner() {
  const [offline, setOffline] = React.useState(false);
  React.useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-[90] flex items-center justify-center gap-2 bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-950 shadow-sm dark:bg-amber-950 dark:text-amber-100" role="status">
      <WifiOff className="h-3.5 w-3.5" /> You are offline. You can keep editing locally on this device; cloud sync will resume when you reconnect.
    </div>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ToastProvider>
        <OfflineBanner />
        {children}
      </ToastProvider>
    </NextThemesProvider>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useThemeSafe();
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? '☀' : '☾'}
    </button>
  );
}

import { useTheme } from 'next-themes';
function useThemeSafe() {
  const { theme, setTheme } = useTheme();
  return { theme, setTheme };
}
