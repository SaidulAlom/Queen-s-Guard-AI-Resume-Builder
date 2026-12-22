'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiFetch } from '@/lib/client-api';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { formatDateTime } from '@/lib/utils';

type Row = Record<string, unknown> & { id: string };

export function BillingClient({
  subscriptions, orders, invoices, payments, refunds, gstRegistered,
}: {
  subscriptions: Row[]; orders: Row[]; invoices: Array<{ id: string; number: string; total_paise: number; gst_paise: number; is_test: boolean; issued_at: string; financial_year: string }>;
  payments: Array<Row & { amount_paise: number; refunded_amount_paise: number; status: string; captured_at: string | null; is_test: boolean; razorpay_payment_id: string; orderDownloadedAt: string | null; previewRefundPaise: number }>;
  refunds: Row[]; gstRegistered: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [confirmRefund, setConfirmRefund] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [refundPaymentId, setRefundPaymentId] = useState(payments.find((p) => p.status === 'captured' || p.status === 'partially_refunded')?.id || '');
  const [reasonType, setReasonType] = useState<'nothing_downloaded' | 'duplicate' | 'technical_failure' | 'other'>('nothing_downloaded');
  const [reasonText, setReasonText] = useState('');

  async function cancelSub(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/subscriptions/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Cancelled by user in Billing page' }) });
      setMessage(res.message || 'Cancelled — no further charge will be taken. Access continues to the end of your current period.');
      setConfirmCancel(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel subscription.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusyId('refund');
    try {
      const res = await apiFetch<{ message?: string; outcome?: string }>('/api/refunds/request', {
        method: 'POST',
        body: JSON.stringify({ paymentId: refundPaymentId, reasonType, reason: reasonText }),
      });
      setMessage(res.message || 'Refund request received.');
      setReasonText('');
      setConfirmRefund(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit refund request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}

      <Card id="subscriptions">
        <CardHeader><CardTitle className="text-lg">Subscriptions &amp; passes (cancel in 2 clicks)</CardTitle></CardHeader>
        <CardContent>
          {subscriptions.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">You do not have any active or past passes/subscriptions yet. Free accounts never auto-renew.</p>
          ) : (
            <ul className="space-y-3">
              {subscriptions.map((s) => {
                const planObj = (s.plans as { name?: string } | null)?.name || 'Plan';
                const canCancel = (s.provider_mode === 'razorpay') && !s.cancel_at_period_end && ['active', 'trialing', 'created', 'authenticated'].includes(String(s.status));
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div>
                      <p className="font-semibold">{planObj} <Badge variant="neutral">{s.provider_mode === 'fixed_term' ? 'Fixed-term (never renews)' : 'AutoPay subscription'}</Badge></p>
                      <p className="mt-1 text-xs text-slate-500">
                        Status: {String(s.status)}{s.cancel_at_period_end ? ' · will end on period end' : ''} · Period ends: {s.current_period_end ? formatDateTime(s.current_period_end as string) : '—'}
                      </p>
                    </div>
                    {canCancel ? (
                      confirmCancel === s.id ? (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="destructive" onClick={() => void cancelSub(s.id)} disabled={busyId === s.id}>
                            {busyId === s.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null} Confirm cancel — keep access till period end
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmCancel(null)}>Keep plan</Button>
                        </div>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => setConfirmCancel(s.id)}>Cancel subscription</Button>
                      )
                    ) : s.provider_mode === 'fixed_term' ? (
                      <span className="text-xs text-slate-500">Nothing to cancel — expires automatically on end date.</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">Invoices ({invoices.length})</CardTitle></CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="text-sm text-slate-600">Invoices appear here automatically after verified payment capture.</p>
            ) : (
              <ul className="space-y-2">
                {invoices.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                    <div>
                      <p className="font-semibold">{inv.number} · {formatPaiseInr(inv.total_paise)}</p>
                      <p className="text-slate-500">{formatDateTime(inv.issued_at)} {inv.gst_paise > 0 && gstRegistered ? `· GST ₹${(inv.gst_paise / 100).toFixed(2)}` : '· No GST charged (not registered)'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {inv.is_test ? <Badge variant="warning">TEST</Badge> : <Badge variant="default">Paid</Badge>}
                      <a href={`/api/invoices/${inv.id}?download=1`} className="rounded-md bg-[#1D4ED8] px-3 py-2 font-semibold text-white" download>PDF</a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg">Orders ({orders.length})</CardTitle></CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <p className="text-sm text-slate-600">No orders yet.</p>
            ) : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2.5 text-xs dark:bg-slate-800">
                    <div>
                      <p className="font-semibold">{(o.plans as { name?: string } | null)?.name || 'Order'} · {formatPaiseInr(Number(o.amount_paise))}</p>
                      <p className="text-slate-500">{formatDateTime(o.created_at as string)} · {o.checkout_kind === 'fixed_term' ? `${o.access_days ?? 30}-day pass` : 'one-time'}</p>
                    </div>
                    <Badge variant={o.status === 'paid' ? 'default' : o.status === 'refunded' ? 'danger' : 'warning'}>{String(o.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">Request a refund</CardTitle></CardHeader>
        <CardContent>
          <p className="mb-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Exact policy applied by our code: full refund within <strong>7 days</strong> if nothing from this order was downloaded; <strong>duplicate charges</strong> are refunded in full regardless of downloads; <strong>proven technical failure</strong> preventing export goes to human admin review with a recorded reason. Once refunded in full, paid entitlements from that order are revoked (or if it was a duplicate charge, only the extra payment is refunded and your unlock stays active).
          </p>
          {payments.filter((p) => p.status === 'captured' || p.status === 'partially_refunded').length === 0 ? (
            <p className="text-sm text-slate-500">You have no captured payments to request a refund for.</p>
          ) : (
            <form onSubmit={submitRefund} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="refund-payment">Select payment</Label>
                  <Select id="refund-payment" className="mt-1" value={refundPaymentId} onChange={(e) => setRefundPaymentId(e.target.value)}>
                    {payments.filter((p) => p.status === 'captured' || p.status === 'partially_refunded').map((p) => (
                      <option key={p.id} value={p.id}>{formatPaiseInr(p.amount_paise - (p.refunded_amount_paise || 0))} remaining · {p.captured_at ? formatDateTime(p.captured_at) : p.razorpay_payment_id}{p.is_test ? ' (TEST)' : ''}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="refund-reason-type">Reason type</Label>
                  <Select id="refund-reason-type" className="mt-1" value={reasonType} onChange={(e) => setReasonType(e.target.value as typeof reasonType)}>
                    <option value="nothing_downloaded">Nothing downloaded (within 7 days → auto-approved)</option>
                    <option value="duplicate">Duplicate charge (auto-approved)</option>
                    <option value="technical_failure">Technical failure preventing download (admin review)</option>
                    <option value="other">Other billing question (admin/support review)</option>
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="refund-reason-text">Explain what happened (min 10 characters)</Label>
                <Textarea id="refund-reason-text" rows={3} className="mt-1" value={reasonText} onChange={(e) => setReasonText(e.target.value)} placeholder="Tell us what you tried or which export failed…" maxLength={900} required minLength={10} />
              </div>
              {confirmRefund ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busyId === 'refund' || reasonText.trim().length < 10} className="min-h-11">
                    {busyId === 'refund' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Confirm &amp; submit refund request
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setConfirmRefund(null)}>Cancel</Button>
                </div>
              ) : (
                <Button type="button" onClick={() => setConfirmRefund('open')} disabled={reasonText.trim().length < 10 || !refundPaymentId} className="min-h-11">Review refund request</Button>
              )}
            </form>
          )}

          {refunds.length > 0 ? (
            <div className="mt-5">
              <p className="text-sm font-semibold">Past refund requests</p>
              <ul className="mt-2 space-y-1 text-xs">
                {refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between rounded bg-slate-50 p-2 dark:bg-slate-800">
                    <span>{formatPaiseInr(Number(r.amount_paise))} · {String(r.reason || '').slice(0, 70)}</span>
                    <Badge variant="neutral">{String(r.status)}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
