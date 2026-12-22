import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { MarketingShell } from '@/components/public/marketing-shell';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'Institution Portal (/org) — [V2] Coming Later',
  description: 'QueensGuard institutional portal (/org) is a planned V2 feature. Colleges can request a free workshop or pilot starting in Assam today.',
  path: '/org',
  noIndex: true,
});

export default function OrgV2InfoPage() {
  return (
    <MarketingShell>
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="mb-4 flex justify-center gap-2">
          <Badge variant="warning">[V2] Not live yet</Badge>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Institution Portal (/org)</h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
          PRD Section 13 lists <code>/org</code> as <strong>(V2)</strong> — institutional members, invites, placement progress tracking and institutional billing are planned for later, not part of the MVP launch scope.
        </p>
        <Alert variant="info" className="mt-6 text-left">
          You landed on an honest placeholder page rather than a half-built dashboard pretending to manage student accounts. Students can build and download resumes individually right now using their own free accounts.
        </Alert>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href="/for-colleges">For colleges — workshops &amp; pilots</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/app">Student free workspace</Link></Button>
        </div>
        <Card className="mt-10 text-left">
          <CardHeader><CardTitle className="text-sm">What is planned for institutional accounts (later)</CardTitle></CardHeader>
          <CardContent className="text-xs text-slate-600 dark:text-slate-300">
            <p>Organisation-owned member lists, verified domain invites, placement-cell progress summaries (only metrics students consented to share — never their private resume drafts without permission), institutional seat billing, and onboarding support.</p>
          </CardContent>
        </Card>
      </div>
    </MarketingShell>
  );
}
