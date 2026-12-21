'use client';

import { useMemo, useState } from 'react';
import { Check, Pencil, X, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export interface DiffCardProps {
  title: string;
  fieldLabel?: string;
  before: string;
  after: string;
  warnings?: string[];
  questions?: string[];
  onAccept: (finalText: string) => void | Promise<void>;
  onReject?: () => void;
  busy?: boolean;
  className?: string;
}

function tokenize(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}

export function DiffCard({ title, fieldLabel, before, after, warnings = [], questions = [], onAccept, onReject, busy = false, className }: DiffCardProps) {
  const [draft, setDraft] = useState(after);
  const [editing, setEditing] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const { removedWords, addedWords } = useMemo(() => {
    const a = new Set(tokenize(before).map((w) => w.toLowerCase()).filter((w) => w.trim()));
    const b = new Set(tokenize(after).map((w) => w.toLowerCase()).filter((w) => w.trim()));
    return {
      removedWords: new Set([...a].filter((w) => !b.has(w))),
      addedWords: new Set([...b].filter((w) => !a.has(w))),
    };
  }, [before, after]);

  const effectiveText = draft.trim() || after;

  return (
    <div className={cn('rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h4>
        {fieldLabel ? <Badge variant="neutral">{fieldLabel}</Badge> : null}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-md bg-slate-50 p-3 text-sm leading-relaxed text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Original</p>
          <p className="whitespace-pre-wrap">
            {before.split(/(\s+)/).map((token, i) => (
              token.trim() && removedWords.has(token.toLowerCase())
                ? <mark key={i} className="bg-red-100 text-red-900 line-through dark:bg-red-950 dark:text-red-200">{token}</mark>
                : <span key={i}>{token}</span>
            ))}
          </p>
        </div>
        <div className="rounded-md bg-blue-50/60 p-3 text-sm leading-relaxed text-slate-900 dark:bg-blue-950/30 dark:text-blue-50">
          <div className="mb-1 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#1D4ED8] dark:text-blue-300">Suggested</p>
            <button type="button" onClick={() => { setDraft(after); setEditing((v) => !v); }} className="inline-flex min-h-7 items-center gap-1 rounded px-1.5 text-xs text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800">
              <Pencil className="h-3 w-3" /> {editing ? 'Done' : 'Edit'}
            </button>
          </div>
          {editing ? (
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} aria-label="Edit suggested text" />
          ) : (
            <p className="whitespace-pre-wrap">
              {effectiveText.split(/(\s+)/).map((token, i) => (
                token.trim() && addedWords.has(token.toLowerCase())
                  ? <mark key={i} className="rounded bg-emerald-100 px-0.5 font-medium text-emerald-950 dark:bg-emerald-950 dark:text-emerald-200">{token}</mark>
                  : <span key={i}>{token}</span>
              ))}
            </p>
          )}
        </div>
      </div>
      {warnings.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs text-[#B45309] dark:text-amber-300">
          {warnings.map((w, i) => <li key={i} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}</li>)}
        </ul>
      ) : null}
      {questions.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {questions.map((q, i) => <li key={i}>• Question for you: {q}</li>)}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="success"
          disabled={busy}
          onClick={async () => {
            await onAccept(effectiveText);
            setAccepted(true);
          }}
        >
          <Check className="h-4 w-4" /> {accepted ? 'Applied (apply again)' : 'Accept'}
        </Button>
        {onReject ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={onReject}>
            <X className="h-4 w-4" /> Reject
          </Button>
        ) : null}
      </div>
    </div>
  );
}
