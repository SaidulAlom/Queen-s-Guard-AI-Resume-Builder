import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Providers } from '@/components/providers';
import { getPublicEnv } from '@/lib/env';
import './globals.css';

const inter = localFont({
  src: [
    { path: '../assets/fonts/inter-400.woff2', weight: '400', style: 'normal' },
    { path: '../assets/fonts/inter-500.woff2', weight: '500', style: 'normal' },
    { path: '../assets/fonts/inter-600.woff2', weight: '600', style: 'normal' },
    { path: '../assets/fonts/inter-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-inter',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

const sourceSerif = localFont({
  src: [
    { path: '../assets/fonts/source-serif-400.woff2', weight: '400', style: 'normal' },
    { path: '../assets/fonts/source-serif-600.woff2', weight: '600', style: 'normal' },
    { path: '../assets/fonts/source-serif-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-serif-display',
  display: 'swap',
  fallback: ['Georgia', 'serif'],
});

export const metadata: Metadata = {
  metadataBase: new URL(getPublicEnv().siteUrl),
  title: {
    default: 'QueensGuard Resume AI — Tailor your real experience to the job',
    template: '%s | QueensGuard Resume AI',
  },
  description:
    'Truthful, ATS-readable resumes and cover letters in INR with UPI and an honest one-time unlock. No invented claims. Pay once if you want.',
  applicationName: 'QueensGuard Resume AI',
  openGraph: {
    type: 'website',
    siteName: 'QueensGuard Resume AI',
    locale: 'en_IN',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1120' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning className={`${inter.variable} ${sourceSerif.variable}`}>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
