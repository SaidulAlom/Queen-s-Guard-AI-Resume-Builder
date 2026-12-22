import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { MarketingShell } from '@/components/public/marketing-shell';
import { ContactForm } from '@/components/public/contact-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { getPublicBusinessInfo } from '@/lib/settings';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Contact & Grievance Support — QueensGuard Resume',
  description: 'Contact QueensGuard support for billing, refunds, privacy and technical questions. Direct grievance email and ticket system provided.',
  path: '/contact',
});

export default async function ContactPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rawCat = typeof sp.category === 'string' ? sp.category : 'general';
  const cat = ['general', 'billing', 'refund', 'technical', 'privacy', 'grievance'].includes(rawCat) ? rawCat : 'general';
  const biz = await getPublicBusinessInfo();
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Contact us</h1>
          <p className="mt-3 max-w-3xl text-base text-slate-600 dark:text-slate-300">
            Questions about billing, refunds, privacy or how your resume data is used? Send a ticket below or write directly to our support or grievance email. We do not use AI to auto-reply to support tickets ([V2] — planned only after strict FAQ-grounding review).
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Send a support ticket</CardTitle></CardHeader>
          <CardContent>
            <ContactForm defaultCategory={cat} nonce={nonce} />
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle className="text-base">Business &amp; support details</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Operator</p>
                <p className="font-medium">{biz.operator}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Official website</p>
                <p className="font-medium">{biz.launchDomain}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Support email</p>
                <p className="font-medium"><a href={`mailto:${biz.supportEmail}`} className="text-[#1D4ED8] underline">{biz.supportEmail}</a></p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Grievance / privacy escalation email</p>
                <p className="font-medium"><a href={`mailto:${biz.grievanceEmail}`} className="text-[#1D4ED8] underline">{biz.grievanceEmail}</a></p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Minimum user age</p>
                <p>{biz.minimumAge} years and above (18+)</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">GST registration</p>
                <p>{biz.gstRegistered ? 'Registered seller (see invoices for GST details)' : 'Not registered for GST under current seller settings — no GST is charged.'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Postal address</p>
                {biz.postalAddress ? (
                  <p>{biz.postalAddress}</p>
                ) : (
                  <Alert variant="info" className="mt-1 text-xs">
                    Physical postal address is not yet configured in <code>app_settings.public_business</code>. Do not mail physical documents to an assumed address — use email or the ticket form above. The operator will publish the registered postal address here before live payment gateway activation.
                  </Alert>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Before writing to us</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>• Most billing answers (what unlocks, cancellation in 2 clicks, invoices) are on <Link href="/app/billing" className="text-[#1D4ED8] underline">Billing</Link> and our <Link href="/faq" className="text-[#1D4ED8] underline">searchable FAQ</Link>.</p>
              <p>• Refund rules are written plainly on <Link href="/refunds" className="text-[#1D4ED8] underline">/refunds</Link>. If you want a refund, use Billing → Request a refund so eligibility runs in code.</p>
              <p>• Never share your password, Aadhaar, PAN, OTP or card number with support.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </MarketingShell>
  );
}
