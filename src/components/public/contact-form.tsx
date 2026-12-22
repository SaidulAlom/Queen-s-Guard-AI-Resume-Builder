'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Loader2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert } from '@/components/ui/alert';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { apiFetch } from '@/lib/client-api';

export function ContactForm({ defaultCategory = 'general', defaultSubject = '', categoryOptions, nonce, lockCategory = false, subjectPlaceholder }: {
  defaultSubject?: string;
  defaultCategory?: string;
  categoryOptions?: Array<{ value: string; label: string }>;
  nonce?: string;
  lockCategory?: boolean;
  subjectPlaceholder?: string;
}) {
  const cats = categoryOptions ?? [
    { value: 'general', label: 'General question' },
    { value: 'billing', label: 'Billing / plan question' },
    { value: 'refund', label: 'Refund request help' },
    { value: 'technical', label: 'Technical / download issue' },
    { value: 'privacy', label: 'Privacy & data request' },
    { value: 'grievance', label: 'Grievance (escalated priority)' },
  ];

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ reference: string; message: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiFetch<{ reference: string; message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, category: lockCategory ? defaultCategory : category, subject: subject.trim(), message: message.trim(), ...(token ? { turnstileToken: token } : {}) }),
      });
      setResult(res);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit ticket.');
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <Alert variant="success" title={`Ticket received — reference ${result.reference}`}>
        <p className="mt-1 text-sm">{result.message}</p>
        <p className="mt-2 text-xs">Save this reference number. If your question relates to a refund, also use <Link href="/app/billing" className="underline font-semibold">Billing → Request a refund</Link> so our system can check download dates automatically.</p>
        <div className="mt-4">
          <Button type="button" variant="outline" size="sm" onClick={() => setResult(null)}>Submit another message</Button>
        </div>
      </Alert>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" data-testid="contact-form">
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ct-name">Your name *</Label>
          <Input id="ct-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={100} required placeholder="Your full name" />
        </div>
        <div>
          <Label htmlFor="ct-email">Email for our reply *</Label>
          <Input id="ct-email" type="email" className="mt-1" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required placeholder="you@example.com" />
        </div>
      </div>
      {!lockCategory ? (
        <div>
          <Label htmlFor="ct-cat">Topic</Label>
          <Select id="ct-cat" className="mt-1" value={category} onChange={(e) => setCategory(e.target.value)}>
            {cats.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
        </div>
      ) : null}
      <div>
        <Label htmlFor="ct-subj">Subject *</Label>
        <Input id="ct-subj" className="mt-1" value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={160} required placeholder={subjectPlaceholder ?? 'Short summary of your question'} />
      </div>
      <div>
        <Label htmlFor="ct-msg">Message * (minimum 10 characters)</Label>
        <Textarea id="ct-msg" className="mt-1" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={4000} required placeholder="Tell us what happened. Please do NOT paste Aadhaar, PAN, bank passwords or card numbers — we never ask for them." />
        <p className="mt-1 text-right text-xs text-slate-400">{message.length}/4,000</p>
      </div>
      <TurnstileWidget nonce={nonce} onToken={onToken} />
      <Button type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />} Send message to support
      </Button>
      <p className="text-xs leading-relaxed text-slate-500">Limit: 5 messages per day per network to prevent abuse. Messages are saved as support tickets in our admin console for human review — automated AI ticket replies are [V2] and not used here. Automated email notifications to your inbox require RESEND_API_KEY configured on our server; if configured, we will also notify you there.</p>
    </form>
  );
}
