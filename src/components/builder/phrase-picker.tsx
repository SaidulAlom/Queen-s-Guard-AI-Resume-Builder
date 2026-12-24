'use client';

import { useMemo, useState } from 'react';
import { Check, Plus, Search, Sparkles } from 'lucide-react';
import { ROLE_PHRASE_PACKS } from '@/features/resume/phrase-library';

export type PhrasePickerKind = 'bullets' | 'skills' | 'summaries';

export function PhrasePicker({
  kind,
  defaultRoleId = 'software-engineer',
  existingItems = [],
  onSelect,
  title,
}: {
  kind: PhrasePickerKind;
  defaultRoleId?: string;
  existingItems?: string[];
  onSelect: (text: string) => void;
  title?: string;
}) {
  const [roleId, setRoleId] = useState(
    ROLE_PHRASE_PACKS.some((p) => p.id === defaultRoleId) ? defaultRoleId : ROLE_PHRASE_PACKS[0]!.id,
  );
  const [query, setQuery] = useState('');
  const [recentlyAdded, setRecentlyAdded] = useState<string | null>(null);

  const activePack = ROLE_PHRASE_PACKS.find((p) => p.id === roleId) ?? ROLE_PHRASE_PACKS[0]!;

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const raw =
      kind === 'bullets'
        ? activePack.experienceBullets
        : kind === 'skills'
          ? activePack.skills
          : activePack.summaries;
    if (!q) return raw;
    return raw.filter((line) => line.toLowerCase().includes(q));
  }, [activePack, kind, query]);

  const normalizedExisting = useMemo(
    () => new Set(existingItems.map((s) => s.trim().toLowerCase()).filter(Boolean)),
    [existingItems],
  );

  function handleAdd(text: string) {
    onSelect(text);
    setRecentlyAdded(text);
    setTimeout(() => {
      setRecentlyAdded((prev) => (prev === text ? null : prev));
    }, 1200);
  }

  return (
    <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-3.5 dark:border-blue-900/70 dark:bg-blue-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
          <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" />
          {title ??
            (kind === 'bullets'
              ? 'Pre-written bullet starters (click + to add)'
              : kind === 'skills'
                ? 'Suggested role skills (click + to add)'
                : 'Ready-made summary starters')}
        </p>
        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
          0 credits
        </span>
      </div>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_1fr]">
        <div>
          <label htmlFor={`phrase-role-${kind}`} className="sr-only">
            Filter phrases by role
          </label>
          <select
            id={`phrase-role-${kind}`}
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {ROLE_PHRASE_PACKS.map((pack) => (
              <option key={pack.id} value={pack.id}>
                {pack.label}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <label htmlFor={`phrase-search-${kind}`} className="sr-only">
            Search pre-written phrases
          </label>
          <input
            id={`phrase-search-${kind}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search keyword (e.g. SQL, Excel)..."
            className="min-h-11 w-full rounded-md border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">No phrases match &ldquo;{query}&rdquo;. Try another keyword or role.</p>
      ) : kind === 'skills' ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {items.map((skill) => {
            const added = normalizedExisting.has(skill.toLowerCase()) || recentlyAdded === skill;
            return (
              <button
                key={skill}
                type="button"
                disabled={normalizedExisting.has(skill.toLowerCase())}
                onClick={() => handleAdd(skill)}
                className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  added
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                {skill}
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
          {items.map((phrase) => {
            const justAdded = recentlyAdded === phrase;
            return (
              <li
                key={phrase}
                className="flex items-start justify-between gap-2.5 rounded-md border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <span className="min-w-0 flex-1">{phrase}</span>
                <button
                  type="button"
                  onClick={() => handleAdd(phrase)}
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                    justAdded
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#1D4ED8] text-white hover:bg-blue-800'
                  }`}
                >
                  {justAdded ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {justAdded ? 'Added' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
        Edit every added phrase to match your real work. Replace any <code>[brackets]</code> with true facts before exporting.
      </p>
    </div>
  );
}
