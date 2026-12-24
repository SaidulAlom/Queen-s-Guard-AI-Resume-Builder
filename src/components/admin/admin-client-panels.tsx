'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { formatDateTime } from '@/lib/utils';

function useRunner() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(key: string, payload: Record<string, unknown>, after?: () => void) {
    setBusy(key);
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ message?: string }>('/api/admin/actions', { method: 'POST', body: JSON.stringify(payload) });
      setMsg(res.message || 'Action completed.');
      after?.();
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(null);
    }
  }
  return { busy, msg, err, setMsg, setErr, run };
}

function Feedback({ msg, err }: { msg: string | null; err: string | null }) {
  return (
    <>
      {err ? <Alert variant="danger" className="mb-3">{err}</Alert> : null}
      {msg ? <Alert variant="success" className="mb-3">{msg}</Alert> : null}
    </>
  );
}

// ---------------- USERS ----------------

export interface AdminUserRow {
  id: string; name: string; email: string | null; status: string; createdAt: string; referralCode: string;
  lightCredits?: number; deepCredits?: number;
}

export function UsersPanel({ initialUsers }: { initialUsers: AdminUserRow[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [amountByUser, setAmountByUser] = useState<Record<string, string>>({});
  const [poolByUser, setPoolByUser] = useState<Record<string, 'light' | 'deep'>>({});
  const [reasonByUser, setReasonByUser] = useState<Record<string, string>>({});
  const { busy, msg, err, run } = useRunner();

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    try {
      const r = await apiFetch<{ users: AdminUserRow[] }>(`/api/admin/actions?q=${encodeURIComponent(q)}`);
      setUsers(r.users);
    } finally {
      setSearching(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Users — search, credits, suspend (no resume text shown)</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Feedback msg={msg} err={err} />
        <form onSubmit={(e) => void search(e)} className="flex flex-wrap items-center gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email (supports @), referral code or user UUID" className="min-w-0 w-full flex-1 sm:min-w-[240px]" aria-label="Search users" />
          <Button type="submit" disabled={searching} className="min-h-11 w-full sm:w-auto">{searching ? 'Searching…' : 'Search users'}</Button>
        </form>
        <div className="space-y-3">
          {users.length === 0 ? <p className="text-sm text-slate-500">No matching users found.</p> : null}
          {users.map((u) => {
            const rKey = `user-${u.id}`;
            const reason = reasonByUser[u.id] || '';
            const amount = Number(amountByUser[u.id] || '10');
            return (
              <div key={u.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{u.name || 'Unnamed'} · <span className="break-all font-mono font-normal text-slate-500">{u.email || 'No email (guest)'}</span></p>
                    <p className="break-all text-slate-500">ID {u.id} · Joined {formatDateTime(u.createdAt)} · Credits: {u.lightCredits ?? 0} light, {u.deepCredits ?? 0} deep</p>
                  </div>
                  <Badge variant={u.status === 'active' ? 'default' : 'danger'}>{u.status}</Badge>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                  <div>
                    <Label className="text-[11px]">Credit pool</Label>
                    <Select value={poolByUser[u.id] || 'light'} onChange={(e) => setPoolByUser((s) => ({ ...s, [u.id]: e.target.value as 'light' | 'deep' }))}>
                      <option value="light">Light</option>
                      <option value="deep">Deep</option>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-[11px]">Amount (+ or -)</Label>
                    <Input type="number" value={amountByUser[u.id] ?? '10'} onChange={(e) => setAmountByUser((s) => ({ ...s, [u.id]: e.target.value }))} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-[11px]">Mandatory reason (audit log)</Label>
                    <Input value={reason} onChange={(e) => setReasonByUser((s) => ({ ...s, [u.id]: e.target.value }))} placeholder="e.g. college pilot onboarding top-up" />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" disabled={reason.trim().length < 3 || busy !== null} onClick={() => void run(rKey, { action: 'credits.grant', userId: u.id, pool: poolByUser[u.id] || 'light', amount, reason })}>
                    {busy === rKey ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null} Apply credit change
                  </Button>
                  <Button size="sm" variant="outline" disabled={reason.trim().length < 3 || busy !== null}
                    onClick={() => void run(rKey, { action: 'user.status', userId: u.id, status: u.status === 'suspended' ? 'active' : 'suspended', reason })}>
                    {u.status === 'suspended' ? 'Reactivate account' : 'Suspend account'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------- REFUNDS ----------------

export function RefundsPanel({ refunds }: { refunds: Array<Record<string, unknown> & { id: string }> }) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const { busy, msg, err, run } = useRunner();
  return (
    <Card>
      <CardHeader><CardTitle>Refund requests — approve or reject with recorded reason</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Feedback msg={msg} err={err} />
        {refunds.length === 0 ? <p className="text-sm text-slate-500">No refund records yet.</p> : null}
        {refunds.map((r) => {
          const st = String(r.status);
          const canDecide = st === 'requested' || st === 'approved' || st === 'failed';
          const reason = reasons[r.id] || '';
          return (
            <div key={r.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-semibold text-sm">{formatPaiseInr(Number(r.amount_paise))} · Payment {String(r.payment_id)}</p>
                <Badge variant={st === 'processed' ? 'default' : st === 'rejected' ? 'danger' : 'warning'}>{st}</Badge>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">User reason: {String(r.reason || '—')}</p>
              <p className="text-slate-500">Requested {formatDateTime(String(r.created_at))} · auto_approved={String(Boolean(r.auto_approved))} · User ID {String(r.user_id || '—')}</p>
              {canDecide ? (
                <div className="mt-3 space-y-2">
                  <Label className="text-[11px]">Admin decision reason (required, recorded in audit log)</Label>
                  <div className="flex flex-wrap gap-2">
                    <Input value={reason} onChange={(e) => setReasons((s) => ({ ...s, [r.id]: e.target.value }))} placeholder="e.g. verified technical failure / outside policy" className="min-w-0 w-full flex-1 sm:min-w-[240px]" />
                    <Button size="sm" disabled={busy !== null || reason.trim().length < 3} onClick={() => void run(r.id, { action: 'refund.approve', refundId: r.id, reason })}>Approve refund</Button>
                    <Button size="sm" variant="outline" disabled={busy !== null || reason.trim().length < 3} onClick={() => void run(r.id + 'rej', { action: 'refund.reject', refundId: r.id, reason })}>Reject</Button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// ---------------- PAYMENTS ----------------

export function PaymentsPanel({ payments, orders }: { payments: Array<Record<string, unknown> & { id: string }>; orders: Array<Record<string, unknown> & { id: string }> }) {
  const [reasonByPay, setReasonByPay] = useState<Record<string, string>>({});
  const [amountByPay, setAmountByPay] = useState<Record<string, string>>({});
  const { busy, msg, err, run } = useRunner();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Payments ({payments.length} recent)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Feedback msg={msg} err={err} />
          {payments.length === 0 ? <p className="text-sm text-slate-500">No payments recorded yet — database is clean (no fake seed payments).</p> : null}
          {payments.map((p) => {
            const amt = Number(p.amount_paise);
            const ref = Number(p.refunded_amount_paise || 0);
            const rem = Math.max(0, amt - ref);
            const reason = reasonByPay[p.id] || '';
            return (
              <div key={p.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-semibold">{String(p.razorpay_payment_id)} · {formatPaiseInr(amt)} {ref > 0 ? `(refunded ${formatPaiseInr(ref)})` : ''}</p>
                  <div className="flex gap-1">
                    <Badge variant="neutral">{String(p.status)}</Badge>
                    {p.is_test ? <Badge variant="warning">TEST (simulator)</Badge> : <Badge variant="default">Live gateway</Badge>}
                  </div>
                </div>
                <p className="mt-1 text-slate-500">Method {String(p.method || '—')} · Captured {p.captured_at ? formatDateTime(String(p.captured_at)) : '—'} · User {String(p.user_id || '—')}</p>
                {rem > 0 && (p.status === 'captured' || p.status === 'partially_refunded') ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <div className="w-full sm:w-32"><Label className="text-[11px]">Refund ₹</Label><Input value={amountByPay[p.id] ?? String((rem / 100).toFixed(2))} onChange={(e) => setAmountByPay((s) => ({ ...s, [p.id]: e.target.value }))} /></div>
                    <Input value={reason} onChange={(e) => setReasonByPay((s) => ({ ...s, [p.id]: e.target.value }))} placeholder="Reason (mandatory for manual refund)" className="min-w-0 w-full flex-1 sm:min-w-[200px]" aria-label="Manual refund reason" />
                    <Button size="sm" variant="outline" disabled={busy !== null || reason.trim().length < 3} onClick={() => void run(p.id, {
                      action: 'refund.manual', paymentId: p.id,
                      amountPaise: Math.round(Number(amountByPay[p.id] ?? String(rem / 100)) * 100), reason,
                    })}>Issue manual refund</Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Orders ({orders.length} recent — including unpaid created attempts)</CardTitle></CardHeader>
        <CardContent>
          {orders.length === 0 ? <p className="text-sm text-slate-500">No orders yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b text-slate-500"><th className="p-2">ID / Receipt</th><th className="p-2">Amount</th><th className="p-2">Kind</th><th className="p-2">Status</th><th className="p-2">Downloaded at</th></tr></thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="p-2 font-mono text-[11px]">{String(o.id).slice(0, 8)} · {String(o.receipt || '').slice(0, 16)}</td>
                      <td className="p-2">{formatPaiseInr(Number(o.amount_paise))} (discount {formatPaiseInr(Number(o.discount_paise || 0))})</td>
                      <td className="p-2">{String(o.checkout_kind || '—')}</td>
                      <td className="p-2">{String(o.status)}</td>
                      <td className="p-2">{o.downloaded_at ? formatDateTime(String(o.downloaded_at)) : 'not yet'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------- TEMPLATES ----------------

export function TemplatesPanel({ templates }: { templates: Array<Record<string, unknown> & { id: string }> }) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const { busy, msg, err, run } = useRunner();
  return (
    <Card>
      <CardHeader><CardTitle>Templates (15 catalogue rows — active status &amp; tier editable)</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-slate-500">Changing tier to `free` lets users download styled PDFs of that layout without Pro entitlement. Changing `active` off hides it from new selections and blocks new styled exports of it.</p>
        <Feedback msg={msg} err={err} />
        <div className="grid gap-3 md:grid-cols-2">
          {templates.map((t) => {
            const isMvp = Boolean(t.is_mvp);
            const reason = reasons[t.id] || '';
            return (
              <div key={t.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm">{String(t.name)} <span className="font-mono text-[11px] font-normal text-slate-500">({String(t.slug)})</span></p>
                  <div className="flex gap-1">
                    <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>{String(t.tier)}</Badge>
                    {isMvp ? <Badge variant="default">MVP 6</Badge> : <Badge variant="warning">Post-MVP template</Badge>}
                  </div>
                </div>
                <p className="mt-1 text-slate-500">Class {String(t.class)} · Layout {String(t.layout)} · Active: {String(Boolean(t.active))}</p>
                <Input className="mt-2" value={reason} onChange={(e) => setReasons((s) => ({ ...s, [t.id]: e.target.value }))} placeholder="Reason for change (required)" aria-label={`Reason for ${String(t.name)}`} />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy !== null || reason.trim().length < 3} onClick={() => void run(t.id, { action: 'templates.update', id: t.id, active: !t.active, reason })}>{t.active ? 'Deactivate' : 'Activate'}</Button>
                  <Button size="sm" variant="outline" disabled={busy !== null || reason.trim().length < 3} onClick={() => void run(t.id + 'tier', { action: 'templates.update', id: t.id, tier: t.tier === 'pro' ? 'free' : 'pro', reason })}>Set {t.tier === 'pro' ? 'Free' : 'Pro'} tier</Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------- COUPONS ----------------

export function CouponsPanel({ coupons }: { coupons: Array<Record<string, unknown> & { id: string }> }) {
  const { busy, msg, err, run } = useRunner();
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percent' | 'flat'>('percent');
  const [value, setValue] = useState('10');
  const [minInr, setMinInr] = useState('0');
  const [maxDiscInr, setMaxDiscInr] = useState('');
  const [maxRed, setMaxRed] = useState('');
  const [perUser, setPerUser] = useState('1');
  const [planCodes, setPlanCodes] = useState('');
  const [expires, setExpires] = useState('');
  const [reason, setReason] = useState('');

  function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    void run('create-coupon', {
      action: 'coupons.create',
      code: code.toUpperCase(),
      type,
      value: type === 'flat' ? Math.round(Number(value) * 100) : Number(value),
      minAmountPaise: Math.round(Number(minInr || '0') * 100),
      maxDiscountPaise: type === 'percent' && maxDiscInr.trim() ? Math.round(Number(maxDiscInr) * 100) : null,
      maxRedemptions: maxRed.trim() ? Number(maxRed) : null,
      perUserLimit: Number(perUser || '1'),
      appliesToCodes: planCodes.trim() ? planCodes.split(',').map((s) => s.trim()).filter(Boolean) : [],
      expiresAt: expires.trim() ? new Date(expires).toISOString() : null,
      reason,
    }, () => { setCode(''); setReason(''); });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Create coupon (min final payable ₹49 is enforced in SQL)</CardTitle></CardHeader>
        <CardContent>
          <Feedback msg={msg} err={err} />
          <form onSubmit={createCoupon} className="grid gap-3 sm:grid-cols-3">
            <div><Label>Code (A–Z, 0–9, _)</Label><Input className="mt-1 uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} minLength={3} maxLength={32} required /></div>
            <div><Label>Type</Label><Select className="mt-1" value={type} onChange={(e) => setType(e.target.value as 'percent' | 'flat')}><option value="percent">Percent (%)</option><option value="flat">Flat amount (₹)</option></Select></div>
            <div><Label>{type === 'percent' ? 'Percent off (1–100)' : 'Flat discount (₹)'}</Label><Input type="number" className="mt-1" value={value} onChange={(e) => setValue(e.target.value)} min={1} max={type === 'percent' ? 100 : 100000} required /></div>
            <div><Label>Min order subtotal (₹)</Label><Input type="number" className="mt-1" value={minInr} onChange={(e) => setMinInr(e.target.value)} min={0} /></div>
            {type === 'percent' ? <div><Label>Max discount cap (₹, optional)</Label><Input type="number" className="mt-1" value={maxDiscInr} onChange={(e) => setMaxDiscInr(e.target.value)} min={1} /></div> : null}
            <div><Label>Total redemption limit (optional)</Label><Input type="number" className="mt-1" value={maxRed} onChange={(e) => setMaxRed(e.target.value)} min={1} /></div>
            <div><Label>Per-user limit</Label><Input type="number" className="mt-1" value={perUser} onChange={(e) => setPerUser(e.target.value)} min={1} max={100} /></div>
            <div><Label>Limit to plan codes (comma-sep, optional)</Label><Input className="mt-1" value={planCodes} onChange={(e) => setPlanCodes(e.target.value)} placeholder="pro_monthly, pro_annual" /></div>
            <div><Label>Expires at (optional)</Label><Input type="datetime-local" className="mt-1" value={expires} onChange={(e) => setExpires(e.target.value)} /></div>
            <div className="sm:col-span-3"><Label>Mandatory reason</Label><Input className="mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Campus placement-week campaign" required minLength={3} /></div>
            <div className="sm:col-span-3"><Button type="submit" disabled={busy !== null || reason.trim().length < 3} className="min-h-11">Create coupon</Button></div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Existing coupons ({coupons.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {coupons.length === 0 ? <p className="text-sm text-slate-500">No coupons created yet.</p> : null}
          {coupons.map((c) => {
            const label = c.type === 'percent' ? `${c.value}% off` : `${formatPaiseInr(Number(c.value))} off`;
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                <div>
                  <span className="font-mono font-semibold text-sm">{String(c.code)}</span> · {label} · min order {formatPaiseInr(Number(c.min_amount_paise))} · redeemed {String(c.times_redeemed)}/{c.max_redemptions != null ? String(c.max_redemptions) : '∞'}
                  {c.expires_at ? ` · expires ${formatDateTime(String(c.expires_at))}` : ''}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.active ? 'default' : 'neutral'}>{c.active ? 'Active' : 'Inactive'}</Badge>
                  <CouponToggle id={c.id} active={Boolean(c.active)} />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function CouponToggle({ id, active }: { id: string; active: boolean }) {
  const { busy, run } = useRunner();
  return <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void run('tog', { action: 'coupons.toggle', id, active: !active, reason: active ? 'Deactivated via admin panel' : 'Activated via admin panel' })}>{active ? 'Disable' : 'Enable'}</Button>;
}

// ---------------- FLAGS & AI CAP ----------------

export function FlagsPanel({ flags, aiCapPaise, aiSpentTodayPaise, gstRegistered }: { flags: Array<{ key: string; enabled: boolean; rollout_percent: number }>; aiCapPaise: number; aiSpentTodayPaise: number; gstRegistered: boolean }) {
  const { busy, msg, err, run } = useRunner();
  const [capInr, setCapInr] = useState(String(Math.round(aiCapPaise / 100)));
  const [reason, setReason] = useState('');
  const pct = aiCapPaise > 0 ? Math.round((aiSpentTodayPaise / aiCapPaise) * 100) : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Feature flags (live `feature_flags` table)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Feedback msg={msg} err={err} />
          {flags.map((f) => (
            <div key={f.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
              <div>
                <p className="font-mono font-semibold text-sm">{f.key}</p>
                <p className="text-slate-500">Rollout percent: {f.rollout_percent}% (flag evaluations use enabled + rollout)</p>
              </div>
              <Button size="sm" variant={f.enabled ? 'outline' : 'default'} onClick={() => void run(f.key, { action: 'flags.update', key: f.key, enabled: !f.enabled, rolloutPercent: f.rollout_percent, reason: `Admin toggled ${f.key} from Flags panel` })} disabled={busy !== null}>
                {f.enabled ? 'Disable flag' : 'Enable flag'}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>AI spend cap &amp; GST status</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-xs">
          <p>Today&apos;s estimated AI cost: <strong>{formatPaiseInr(aiSpentTodayPaise)}</strong> of <strong>{formatPaiseInr(aiCapPaise)}</strong> ({pct}% of cap). Alert fires at 70% of cap; free-user AI stops at 100% (IST midnight reset).</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-auto"><Label>Daily spend cap (₹)</Label><Input type="number" className="mt-1 w-full sm:w-32" value={capInr} onChange={(e) => setCapInr(e.target.value)} min={10} /></div>
            <div className="min-w-0 w-full flex-1 sm:min-w-[200px]"><Label>Reason</Label><Input className="mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for changing daily cap" /></div>
            <Button disabled={busy !== null || reason.trim().length < 3 || Number(capInr) * 100 < 1000} onClick={() => void run('cap', { action: 'ai.cap', dailySpendCapPaise: Number(capInr) * 100, reason })}>Update cap</Button>
          </div>
          <p className="text-slate-500">GST registered status (`app_settings.billing.gstRegistered`): <strong>{gstRegistered ? 'true' : 'false (no GST charged or shown — default safe setting)'}</strong>. GST toggles should be done by an accountant-authorised operator in `app_settings.billing` together with a verified GSTIN in `seller.gstin`.</p>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------- SUPPORT ----------------

export interface SupportTicketRow {
  id: string; contact_email: string; name: string; category: string; subject: string; message: string; status: string; admin_reply: string | null; created_at: string; user_id: string | null;
}

export function SupportPanel({ tickets, cannedReplies, emailConfigured }: { tickets: SupportTicketRow[]; cannedReplies: Array<{ id: string; label: string; body: string }>; emailConfigured: boolean }) {
  const { busy, msg, err, run } = useRunner();
  const [replyById, setReplyById] = useState<Record<string, string>>({});
  const [statusById, setStatusById] = useState<Record<string, string>>({});
  const [reasonById, setReasonById] = useState<Record<string, string>>({});

  return (
    <Card>
      <CardHeader><CardTitle>Support tickets ({tickets.length})</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Feedback msg={msg} err={err} />
        <p className="text-xs text-slate-500">
          {emailConfigured ? 'Resend API key IS configured — saving a reply also emails the user.' : 'RESEND_API_KEY is not configured — replies are saved to the ticket, visible on the user record, and notified in-app for signed-in users; no email is claimed as sent.'}
          {' '}FAQ AI answers are [V2] — human admins answer tickets here.
        </p>
        {tickets.length === 0 ? <p className="text-sm text-slate-500">Inbox zero — no tickets submitted yet.</p> : null}
        {tickets.map((t) => (
          <div key={t.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="font-semibold text-sm">{t.subject} <Badge variant="neutral">{t.category}</Badge> <Badge variant="warning">{t.status}</Badge></p>
              <span className="text-slate-500">From {t.name} &lt;{t.contact_email}&gt; · {formatDateTime(t.created_at)}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 dark:bg-slate-800">{t.message}</p>
            {t.admin_reply ? <p className="mt-2 rounded bg-emerald-50 p-2 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"><strong>Previous reply:</strong> {t.admin_reply}</p> : null}
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {cannedReplies.map((cr) => (
                  <Button key={cr.id} size="sm" variant="outline" className="h-9 text-xs" onClick={() => setReplyById((s) => ({ ...s, [t.id]: cr.body }))}>{cr.label}</Button>
                ))}
              </div>
              <Textarea rows={3} value={replyById[t.id] ?? ''} onChange={(e) => setReplyById((s) => ({ ...s, [t.id]: e.target.value }))} placeholder="Write your reply…" />
              <div className="flex flex-wrap items-center gap-2">
                <Select className="w-full sm:w-44" value={statusById[t.id] || 'waiting_on_user'} onChange={(e) => setStatusById((s) => ({ ...s, [t.id]: e.target.value }))}>
                  <option value="waiting_on_user">Waiting on user</option>
                  <option value="in_progress">In progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </Select>
                <Input value={reasonById[t.id] || ''} onChange={(e) => setReasonById((s) => ({ ...s, [t.id]: e.target.value }))} placeholder="Audit reason (e.g. answering user ticket)" className="min-w-0 w-full flex-1 sm:min-w-[200px]" />
                <Button size="sm" disabled={busy !== null || (replyById[t.id] || '').trim().length < 5 || (reasonById[t.id] || '').trim().length < 3}
                  onClick={() => void run(t.id, {
                    action: 'support.reply', ticketId: t.id,
                    reply: replyById[t.id] || '', status: statusById[t.id] || 'waiting_on_user',
                    reason: reasonById[t.id] || '',
                  })}>Save reply</Button>
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ---------------- HEALTH & JOBS ----------------

export function HealthPanel({ jobs }: { jobs: Array<Record<string, unknown> & { id: string }> }) {
  const { busy, msg, err, run } = useRunner();
  const [reason, setReason] = useState('Manual operator job run from Health panel');
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Run jobs &amp; retention maintenance</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-xs">
          <Feedback msg={msg} err={err} />
          <p>Same functions called by `POST /api/internal/jobs` (Bearer <code>CRON_SECRET</code>). In this environment, missing Resend keys cause email jobs to end as <code>cancelled</code> with code <code>EMAIL_PROVIDER_NOT_CONFIGURED</code> — never marked delivered!</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 w-full flex-1 sm:min-w-[220px]"><Label>Reason</Label><Input value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <Button disabled={busy !== null || reason.trim().length < 3} onClick={() => void run('runall', { action: 'jobs.run', mode: 'all', reason })}>{busy === 'runall' ? 'Running…' : 'Run due jobs + retention now'}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent jobs queue ({jobs.length})</CardTitle></CardHeader>
        <CardContent>
          {jobs.length === 0 ? <p className="text-sm text-slate-500">Jobs table is empty (no fake jobs seeded).</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b text-slate-500"><th className="p-2">Type</th><th className="p-2">Status</th><th className="p-2">Attempts</th><th className="p-2">Last error</th><th className="p-2">Run at</th><th className="p-2"></th></tr></thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="p-2 font-mono text-[11px]">{String(j.type)}</td>
                      <td className="p-2">{String(j.status)}</td>
                      <td className="p-2">{String(j.attempts)}/{String(j.max_attempts)}</td>
                      <td className="p-2 font-mono text-[10px]">{String(j.last_error_code || '—')}</td>
                      <td className="p-2">{formatDateTime(String(j.run_at))}</td>
                      <td className="p-2">
                        {j.status === 'failed' || j.status === 'cancelled' ? (
                          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void run(j.id, { action: 'jobs.retry', jobId: j.id, reason: 'Retry requested from admin Health panel' })}>Retry</Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
