'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';

export function ReferralShareBox({ shareUrl, code, applyMode = false }: { shareUrl: string; code: string; applyMode?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(code);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function applyCode() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await apiFetch<{ message: string }>('/api/referrals/apply', { method: 'POST', body: JSON.stringify({ code: value.trim() }) });
      setMsg(r.message);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not apply code.');
    } finally {
      setBusy(false);
    }
  }

  if (applyMode || !shareUrl) {
    return (
      <div className="space-y-2">
        {err ? <Alert variant="danger">{err}</Alert> : null}
        {msg ? <Alert variant="success">{msg}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <Input value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder="Friend's code (e.g. A1B2C3D4E5)" maxLength={24} aria-label="Referral code" className="max-w-xs" />
          <Button onClick={() => void applyCode()} disabled={busy || value.trim().length < 3} className="min-h-11">Apply code</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Input value={shareUrl} readOnly aria-label="Your referral share link" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => {
            void navigator.clipboard.writeText(shareUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => setMsg('Copy blocked by browser — select the link above and press Ctrl+C.'));
          }}
        >
          {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />} Copy link
        </Button>
        <span className="text-xs text-slate-500">Your code: <code className="font-mono font-semibold">{code}</code></span>
      </div>
      {msg ? <p className="text-xs text-slate-600">{msg}</p> : null}
    </div>
  );
}
