'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, ShieldCheck, FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { apiFetch, ClientApiError, newIdempotencyKey } from '@/lib/client-api';
import { formatPaiseInr } from '@/lib/billing/pricing';
import type { PlanCardDisplay } from '@/lib/plan-display';

export interface PricingCardItem {
  planId: string;
  display: PlanCardDisplay;
  serverNotice?: string | null;
}

export interface ResumeOption {
  id: string;
  title: string;
  unlockedPremium?: boolean;
}

interface Props {
  items: PricingCardItem[];
  compact?: boolean;
  showCoupon?: boolean;
  isLoggedIn: boolean;
  isAnonymous?: boolean;
  emailVerified?: boolean;
  resumes?: ResumeOption[] | null;
  nextPath?: string;
  nonce?: string;
  initialResumeId?: string | null;
}

interface ActiveOrderState {
  planCode: string;
  orderId: string;
  razorpayOrderId: string;
  amountPaise: number;
  planName: string;
  termsLine: string;
  resumeId: string | null;
  gatewayMode: 'razorpay' | 'simulator';
  keyId: string | null;
  razorpaySubscriptionId?: string | null;
}

interface RazorpayResponse {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
  razorpay_subscription_id?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void };
  }
}

async function loadRazorpayScript(nonce?: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  const existing = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
  if (existing) {
    return new Promise((resolve) => {
      const t = window.setTimeout(() => resolve(Boolean(window.Razorpay)), 8000);
      existing.addEventListener('load', () => { window.clearTimeout(t); resolve(true); }, { once: true });
      existing.addEventListener('error', () => { window.clearTimeout(t); resolve(false); }, { once: true });
    });
  }
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    if (nonce) s.nonce = nonce;
    const t = window.setTimeout(() => resolve(Boolean(window.Razorpay)), 10000);
    s.onload = () => { window.clearTimeout(t); resolve(Boolean(window.Razorpay)); };
    s.onerror = () => { window.clearTimeout(t); resolve(false); };
    document.body.appendChild(s);
  });
}

export function PlanPricingCards({
  items, compact = false, showCoupon = false, isLoggedIn, isAnonymous = false, emailVerified = false,
  resumes = null, nextPath = '/pricing', nonce, initialResumeId = null,
}: Props) {
  const defaultResume = initialResumeId ?? resumes?.[0]?.id ?? '';
  const [resumeByPlan, setResumeByPlan] = useState<Record<string, string>>({});
  const [couponOpen, setCouponOpen] = useState(showCoupon);
  const [couponInput, setCouponInput] = useState('');
  const [couponState, setCouponState] = useState<Record<string, { valid: boolean; message: string; amountPaise?: number } | 'checking'>>({});
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderState | null>(null);
  const [simBusy, setSimBusy] = useState<'success' | 'fail' | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [paidMessage, setPaidMessage] = useState<{ message: string; resumeId: string | null } | null>(null);

  function chosenResumeFor(code: string): string | null {
    return resumeByPlan[code] ?? defaultResume ?? null;
  }

  async function checkCoupon(code: string) {
    if (!couponInput.trim()) {
      setCouponState((s) => ({ ...s, [code]: { valid: false, message: 'Type a coupon code first.' } }));
      return;
    }
    setCouponState((s) => ({ ...s, [code]: 'checking' }));
    try {
      const r = await apiFetch<{ valid: boolean; message: string; amountPaise?: number }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponInput.trim(), planCode: code }),
      });
      setCouponState((s) => ({ ...s, [code]: r }));
    } catch (e) {
      setCouponState((s) => ({ ...s, [code]: { valid: false, message: e instanceof Error ? e.message : 'Could not validate coupon.' } }));
    }
  }

  async function pollOrderStatus(orderId: string) {
    setConfirmingOrderId(orderId);
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        const r = await apiFetch<{ paid: boolean; message: string }>(`/api/checkout/status?orderId=${encodeURIComponent(orderId)}`);
        if (r.paid) {
          setPaidMessage({ message: r.message, resumeId: activeOrder?.resumeId ?? chosenResumeFor('') });
          setActiveOrder(null);
          setConfirmingOrderId(null);
          return;
        }
      } catch { /* keep polling until 60s */ }
      await new Promise((r) => setTimeout(r, 2500));
    }
    setConfirmingOrderId(null);
    setNotice('We are still confirming with our payment server. Grants happen only after verified payment — check Billing in a moment.');
  }

  async function startCheckout(item: PricingCardItem) {
    const { display } = item;
    setError(null);
    setNotice(null);
    setPaidMessage(null);

    if (display.checkoutKind === 'free') return;

    const canBuy = isLoggedIn && !isAnonymous && emailVerified;
    if (!canBuy) {
      setError('Buying a plan needs a signed-in account with a verified email address (so your unlocks belong to you). Sign in or create a free account first — your resumes stay intact.');
      return;
    }

    const resumeId = chosenResumeFor(display.code);
    if (display.needsResumePick && !resumeId) {
      setError('Please choose which resume this one-time unlock belongs to. Lifetime downloads apply to that one resume.');
      return;
    }

    setBusyPlan(display.code);
    try {
      const endpoint = display.kind === 'subscription' ? '/api/checkout/subscription' : '/api/checkout/order';
      const coupon = couponState[display.code] && (couponState[display.code] as { valid?: boolean }).valid ? couponInput.trim() : undefined;
      const res = await apiFetch<{
        orderId?: string; razorpayOrderId?: string; gatewayMode?: 'razorpay' | 'simulator'; amountPaise?: number; isTest?: boolean;
        keyId?: string | null; planName?: string; resumeId?: string | null; termsLine?: string;
        mode?: string; razorpaySubscriptionId?: string; notice?: string; subscriptionId?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({
          productCode: display.code,
          ...(coupon ? { coupon } : {}),
          ...(display.kind !== 'subscription' && resumeId ? { resumeId } : {}),
        }),
      });

      if (res.notice) setNotice(res.notice);

      if (res.mode === 'razorpay_subscription' && res.razorpaySubscriptionId && res.keyId) {
        const okScript = await loadRazorpayScript(nonce);
        if (!okScript) throw new Error('Could not load secure checkout script. Check your connection and try again.');
        const subId = res.razorpaySubscriptionId;
        const rzp = new window.Razorpay!({
          key: res.keyId,
          subscription_id: subId,
          name: 'QueensGuard.tech',
          description: `${res.planName} subscription`,
          theme: { color: '#1D4ED8' },
          handler: async (response: RazorpayResponse) => {
            setNotice('Subscription mandate authorised — waiting for our server to confirm the charge with Razorpay…');
            await apiFetch('/api/checkout/verify', {
              method: 'POST',
              body: JSON.stringify({ razorpayPaymentId: response.razorpay_payment_id || '', razorpaySubscriptionId: subId, razorpaySignature: response.razorpay_signature || '' }),
            }).catch(() => null);
            setNotice('Subscription authorisation submitted. Activation follows verified Razorpay capture or webhook — refresh Billing shortly.');
          },
        });
        rzp.on('payment.failed', (err) => setError(err.error?.description || 'Payment failed. Nothing was activated.'));
        rzp.open();
        return;
      }

      if (res.orderId && res.razorpayOrderId && res.amountPaise !== undefined) {
        const ord: ActiveOrderState = {
          planCode: display.code,
          orderId: res.orderId,
          razorpayOrderId: res.razorpayOrderId,
          amountPaise: res.amountPaise,
          planName: res.planName || display.name,
          termsLine: res.termsLine || display.termsLine,
          resumeId: res.resumeId || resumeId,
          gatewayMode: res.gatewayMode === 'simulator' || res.isTest ? 'simulator' : 'razorpay',
          keyId: res.keyId || null,
        };
        setActiveOrder(ord);

        if (ord.gatewayMode === 'razorpay' && ord.keyId) {
          const okScript = await loadRazorpayScript(nonce);
          if (!okScript) throw new Error('Could not load Razorpay Checkout script.');
          const rzp = new window.Razorpay!({
            key: ord.keyId,
            order_id: ord.razorpayOrderId,
            amount: ord.amountPaise,
            currency: 'INR',
            name: 'QueensGuard.tech',
            description: ord.planName,
            theme: { color: '#1D4ED8' },
            handler: async (response: RazorpayResponse) => {
              setNotice('Verifying your payment signature with our server…');
              try {
                await apiFetch('/api/checkout/verify', {
                  method: 'POST',
                  body: JSON.stringify({
                    razorpayOrderId: response.razorpay_order_id || ord.razorpayOrderId,
                    razorpayPaymentId: response.razorpay_payment_id || '',
                    razorpaySignature: response.razorpay_signature || '',
                  }),
                });
              } catch (e) {
                setNotice(`Browser callback could not self-activate (${e instanceof Error ? e.message : 'error'}). Our signed webhook will confirm payment if Razorpay captured it.`);
              }
              void pollOrderStatus(ord.orderId);
            },
          });
          rzp.on('payment.failed', (err) => {
            setError(err.error?.description || 'Payment failed or was cancelled. You were not charged for an unlocked feature.');
          });
          rzp.open();
        }
      }
    } catch (e) {
      if (e instanceof ClientApiError && e.code === 'EMAIL_VERIFICATION_REQUIRED') {
        setError('Please verify your email address before buying. Open your inbox link or use the Verify page, then come back.');
      } else if (e instanceof ClientApiError && (e.status === 401 || e.code === 'GUEST_UPGRADE_REQUIRED')) {
        setError('Please sign in with a free email account before buying so we can attach your purchase to a verified account.');
      } else {
        setError(e instanceof Error ? e.message : 'Could not start checkout.');
      }
    } finally {
      setBusyPlan(null);
    }
  }

  async function simulateOutcome(scenario: 'success' | 'fail') {
    if (!activeOrder) return;
    setSimBusy(scenario);
    setError(null);
    try {
      await apiFetch('/api/checkout/simulator-complete', {
        method: 'POST',
        body: JSON.stringify({ orderId: activeOrder.orderId, scenario }),
      });
      if (scenario === 'success') {
        setPaidMessage({
          message: `TEST PAYMENT SUCCESSFUL — ${activeOrder.planName} activated in simulator mode (is_test=true, no real money moved). Download your invoice from Billing.`,
          resumeId: activeOrder.resumeId,
        });
        setActiveOrder(null);
      } else {
        setNotice('Simulated a failed payment. Nothing was charged and no entitlement was granted.');
        setActiveOrder(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Simulator call failed.');
    } finally {
      setSimBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {error ? <Alert variant="danger" title="Payment / checkout notice">{error}</Alert> : null}
      {notice ? <Alert variant="info" title="Checkout details">{notice}</Alert> : null}
      {paidMessage ? (
        <Alert variant="success" title="Your access is active">
          <p>{paidMessage.message}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {paidMessage.resumeId ? (
              <Button asChild size="sm"><Link href={`/app/resumes/${paidMessage.resumeId}/edit?tab=export`}>Download your resume</Link></Button>
            ) : (
              <Button asChild size="sm"><Link href="/app/billing">Go to Billing</Link></Button>
            )}
            <Button asChild size="sm" variant="outline"><Link href="/app/billing">View invoices &amp; orders</Link></Button>
          </div>
        </Alert>
      ) : null}
      {confirmingOrderId ? (
        <Alert variant="info" title="Confirming payment…">
          <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Checking with our payment server (never trusting browser redirect alone).</span>
        </Alert>
      ) : null}

      {activeOrder && activeOrder.gatewayMode === 'simulator' ? (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-slate-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-50">
          <div className="flex items-center gap-2 font-semibold">
            <FlaskConical className="h-5 w-5 text-amber-700" /> LOCAL TEST SIMULATOR — NO REAL MONEY
          </div>
          <p className="mt-1 text-sm">
            Razorpay keys are not configured on this server, so we use an honest local simulator. It creates <code className="font-mono text-xs">is_test=true</code> payments and invoices clearly marked <strong>TEST — NOT A TAX INVOICE</strong>. Invoices never claim real revenue.
          </p>
          <dl className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
            <div><dt className="inline font-semibold">Plan: </dt><dd className="inline">{activeOrder.planName}</dd></div>
            <div><dt className="inline font-semibold">Amount (from DB): </dt><dd className="inline">{formatPaiseInr(activeOrder.amountPaise)}</dd></div>
            <div className="sm:col-span-2"><dt className="inline font-semibold">Order: </dt><dd className="inline font-mono">{activeOrder.razorpayOrderId}</dd></div>
          </dl>
          <p className="mt-2 text-xs font-medium">{activeOrder.termsLine}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void simulateOutcome('success')} disabled={simBusy !== null} className="min-h-11">
              {simBusy === 'success' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Simulate UPI success ({formatPaiseInr(activeOrder.amountPaise)})
            </Button>
            <Button variant="outline" onClick={() => void simulateOutcome('fail')} disabled={simBusy !== null} className="min-h-11">
              {simBusy === 'fail' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Simulate failure
            </Button>
            <Button variant="ghost" onClick={() => setActiveOrder(null)} disabled={simBusy !== null} className="min-h-11">Close</Button>
          </div>
        </div>
      ) : null}

      {!couponOpen && isLoggedIn && !isAnonymous ? (
        <div className="flex justify-end"><Button variant="link" size="sm" onClick={() => setCouponOpen(true)}>Have a coupon code? Enter it here</Button></div>
      ) : null}

      {couponOpen ? (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="min-w-0 w-full flex-1 sm:min-w-[220px]">
            <Label htmlFor="coupon-code-input" className="text-xs">Coupon code (validated on our server — never lowers below minimum payable)</Label>
            <Input id="coupon-code-input" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} placeholder="Enter code e.g. FRESHER10" maxLength={40} className="mt-1 uppercase" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Apply per plan below after typing a code — discount is reserved only when you click Buy.</p>
        </div>
      ) : null}

      <div className={`grid gap-5 ${compact ? 'sm:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-2 xl:grid-cols-4'}`}>
        {items.map((item) => {
          const { display } = item;
          const cState = couponState[display.code];
          const pickedResume = chosenResumeFor(display.code) || '';
          const canBuyNow = isLoggedIn && !isAnonymous && emailVerified;
          const nextUrl = `/login?next=${encodeURIComponent(nextPath)}`;
          const signupUrl = `/signup?next=${encodeURIComponent(nextPath)}`;
          return (
            <Card key={display.code} className={`flex flex-col ${display.code === 'pro_monthly' || (display.kind === 'one_time' && display.priceLabel) ? '' : ''} ${display.kind === 'one_time' ? 'border-2 border-[#1D4ED8]' : ''}`}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg">{display.name}</CardTitle>
                  <Badge variant={display.checkoutKind === 'free' ? 'free' : display.kind === 'one_time' ? 'default' : 'pro'}>
                    {display.checkoutKind === 'free' ? 'Free' : display.kind === 'one_time' ? 'One-time' : display.autoRenews ? 'Subscription' : 'Fixed-term pass'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{display.priceLabel}</span>
                  {display.priceUnitLabel ? <span className="text-xs text-slate-500">{display.priceUnitLabel}</span> : null}
                </div>
                {display.savingsNote ? <p className="mt-1 text-xs font-semibold text-[#15803D]">{display.savingsNote}</p> : null}
                {display.effectiveMonthlyNote ? <p className="mt-0.5 text-xs text-slate-500">{display.effectiveMonthlyNote}</p> : null}
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{display.scopeNote}</p>

                <ul className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-200">
                  {display.features.slice(0, 8).map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                {display.needsResumePick ? (
                  <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/60 p-2.5 dark:border-blue-900 dark:bg-blue-950/30">
                    <Label htmlFor={`resume-for-${display.code}`} className="text-xs font-semibold">Which resume gets lifetime downloads?</Label>
                    {resumes && resumes.length > 0 ? (
                      <Select id={`resume-for-${display.code}`} className="mt-1.5" value={pickedResume} onChange={(e) => setResumeByPlan((s) => ({ ...s, [display.code]: e.target.value }))}>
                        {resumes.map((r) => (
                          <option key={r.id} value={r.id}>{r.title}{r.unlockedPremium ? ' (already unlocked)' : ''}</option>
                        ))}
                      </Select>
                    ) : isLoggedIn && resumes ? (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        You do not have a resume yet. <Link href="/app/new" className="underline">Create one free first</Link>, then buy this unlock for it.
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">After signing in and saving a resume, you will pick which one gets lifetime PDF/DOCX.</p>
                    )}
                  </div>
                ) : null}

                {couponOpen && cState && cState !== 'checking' ? (
                  <p className={`mt-2 text-xs ${cState.valid ? 'font-semibold text-[#15803D]' : 'text-[#B45309]'}`}>{cState.message}</p>
                ) : null}
                {couponOpen && cState === 'checking' ? <p className="mt-2 text-xs text-slate-500">Checking coupon…</p> : null}

                <div className="mt-auto pt-5">
                  <div className="mb-3 rounded-md bg-slate-100 p-2.5 text-xs leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-100" data-testid={`terms-${display.code}`}>
                    <strong>Renewal &amp; terms:</strong> {display.termsLine}
                  </div>

                  {display.checkoutKind === 'free' ? (
                    <Button asChild variant="outline" className="w-full min-h-11">
                      <Link href={isLoggedIn ? '/app' : '/app'}>{isLoggedIn ? 'Open my dashboard' : 'Start free — no card needed'}</Link>
                    </Button>
                  ) : canBuyNow ? (
                    <div className="space-y-2">
                      <Button onClick={() => void startCheckout(item)} disabled={busyPlan !== null} className="w-full min-h-11" data-testid={`buy-${display.code}`}>
                        {busyPlan === display.code ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {display.autoRenews ? `Subscribe — ${display.priceLabel}` : `Buy ${display.priceLabel} — no auto-renewal`}
                      </Button>
                      {!couponOpen && isLoggedIn && !isAnonymous ? (
        <div className="flex justify-end"><Button variant="link" size="sm" onClick={() => setCouponOpen(true)}>Have a coupon code? Enter it here</Button></div>
      ) : null}

      {couponOpen ? (
                        <Button variant="ghost" size="sm" className="w-full min-h-11" onClick={() => void checkCoupon(display.code)} disabled={couponState[display.code] === 'checking'}>
                          Check {couponInput ? `"${couponInput}"` : 'coupon'} on this plan
                        </Button>
                      ) : null}
                    </div>
                  ) : isAnonymous ? (
                    <Button asChild variant="secondary" className="w-full min-h-11">
                      <Link href={signupUrl}>Create free account to buy</Link>
                    </Button>
                  ) : !isLoggedIn ? (
                    <Button asChild variant="secondary" className="w-full min-h-11">
                      <Link href={nextUrl}>Sign in to buy — {display.priceLabel}</Link>
                    </Button>
                  ) : (
                    <div>
                      <Button asChild variant="secondary" className="w-full min-h-11"><Link href="/verify">Verify your email to buy</Link></Button>
                      <p className="mt-1.5 text-[11px] text-slate-500">Unverified accounts cannot purchase (anti-fraud rule).</p>
                    </div>
                  )}

                  <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Final price in INR from live DB settings. Not GST-registered — GST is not added.{' '}
                    <Link href="/refunds" className="underline">Refund policy</Link>.
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {showCoupon === false && isLoggedIn && !isAnonymous ? (
        <p className="text-xs text-slate-500">
          Have a coupon code? <Link href="/app/billing" className="underline">Apply it on your Billing page</Link>.
        </p>
      ) : null}
      <p className="text-xs text-slate-500">
        Checkout is powered by Razorpay (UPI, cards, netbanking) when keys are live. No purchase unlocks anything until our server verifies the payment. <Link href="/terms" className="underline">Terms</Link> · <Link href="/refunds" className="underline">Refunds</Link>
      </p>
    </div>
  );
}
