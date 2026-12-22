import type { ResumeContent } from '@/features/resume/schema';
import { getEditableTargetText, type FactRecord } from '@/features/resume/facts';
import { canonicalKeyword, keywordOrSynonymAppears, normalizeKeyword } from '@/features/ats/synonyms';
import { extractJdKeywords } from '@/features/ats/scoring';

export interface LocalSuggestionItem {
  id: string;
  targetId: string;
  title: string;
  before: string;
  after: string;
  factIds: string[];
  warnings: string[];
  questions: string[];
}

export interface LocalGenerationResult {
  suggestions: LocalSuggestionItem[];
  recommendedSkills: Array<{ skill: string; question: string }>;
  questions: string[];
}

function cleanSpaces(s: string): string {
  return s
    .replace(/\r/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/(\b\w+\b)(\s+\1\b)+/gi, '$1')
    .trim();
}

function tightenPhrasing(text: string): string {
  let t = cleanSpaces(text);
  t = t.replace(/^(?:i am\s+|i\s+)/i, '');
  t = t.replace(/^(?:responsible for\s+(?:managing|handling|maintaining|doing)\s+|responsible for\s+|in charge of\s+)/i, 'Handled ');
  t = t.replace(/^helped\s+(?:in\s+|to\s+)?/i, 'Supported ');
  t = t.replace(/^worked\s+on\s+/i, 'Worked on ');
  if (t.length) t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 0 && !/[.!)]$/.test(t)) t = t.replace(/\s+$/, '') + '.';
  return t;
}

function fixGrammarOnly(text: string): string {
  let t = cleanSpaces(text);
  t = t.replace(/\bi\b/g, 'I');
  if (t.length) t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 10 && !/[.!?]$/.test(t) && !/^[-•]/.test(t)) t += '.';
  return t;
}

function factIdsMentionedIn(text: string, facts: FactRecord[]): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const f of facts) {
    const v = f.value.trim().toLowerCase();
    if (v && v.length >= 2 && lower.includes(v)) found.push(f.id);
  }
  return found;
}

function factIdsForTarget(targetId: string, itemId?: string): string[] {
  if (targetId === 'summary') return ['summary'];
  if (targetId.startsWith('exp:') && itemId) return [`exp:${itemId}:company`, `exp:${itemId}:role`, `exp:${itemId}:dates`];
  if (targetId.startsWith('intern:') && itemId) return [`intern:${itemId}:company`, `intern:${itemId}:role`, `intern:${itemId}:dates`];
  if (targetId.startsWith('proj:') && itemId) return [`proj:${itemId}:name`];
  return [];
}

function validSubset(ids: string[], ledger: FactRecord[]): string[] {
  const have = new Set(ledger.map((f) => f.id));
  return [...new Set(ids)].filter((id) => have.has(id));
}

function fallbackSkillKeywords(jd: string): string[] {
  return extractJdKeywords(jd).required.concat(extractJdKeywords(jd).preferred);
}

export function localGenerateForTask(input: {
  task: string;
  content: ResumeContent;
  ledger: FactRecord[];
  fieldId?: string | null;
  jd?: string | null;
  instruction?: string | null;
}): LocalGenerationResult {
  const { task, content, ledger } = input;
  const jd = (input.jd ?? '').slice(0, 8000);
  const suggestions: LocalSuggestionItem[] = [];
  const questions: string[] = [];

  const makeForTarget = (targetId: string, mode: 'summary' | 'bullet' | 'grammar' | 'rewrite') => {
    const before = getEditableTargetText(content, targetId) ?? '';
    let after = '';
    if (mode === 'summary') {
      // Build summary strictly from ledger facts: roles, employers, skills the user typed.
      const roles = content.experience.map((e) => e.role).filter(Boolean).concat(content.internships.map((e) => e.role).filter(Boolean));
      const companies = content.experience.map((e) => e.company).filter(Boolean);
      const projects = content.projects.map((p) => p.name).filter(Boolean);
      const skills = [...content.technicalSkills, ...content.softSkills].slice(0, 4);
      const headline = content.personal.headline.trim();
      const parts: string[] = [];
      if (headline) parts.push(headline);
      else if (roles[0]) parts.push(roles[0]);
      else if (content.education[0]?.degree) parts.push(content.education[0].degree);

      const sentences: string[] = [];
      if (companies[0] && roles[0]) sentences.push(`${roles[0]} with hands-on work at ${companies[0]}.`);
      else if (roles[0]) sentences.push(`Background in ${roles[0]}.`);
      if (projects[0]) sentences.push(`Built projects such as ${projects.slice(0, 2).join(' and ')}.`);
      else if (content.education[0]?.institution) sentences.push(`${content.education[0].degree ? content.education[0].degree + ' from ' : 'Educated at '}${content.education[0].institution}.`);
      if (skills.length) sentences.push(`Skills include ${skills.join(', ')}.`);
      if (sentences.length === 0) {
        questions.push('What role are you applying for, and what are 2–3 things you have genuinely done (projects, internships or jobs)?');
        return;
      }
      after = sentences.join(' ');
      if (before.trim()) {
        // When rewriting an existing summary locally, keep their facts and tidy only.
        after = fixGrammarOnly(before);
      }
      void parts;
    } else if (mode === 'grammar') {
      after = fixGrammarOnly(before);
      if (after === before) after = before;
    } else if (mode === 'bullet') {
      after = tightenPhrasing(before);
    } else {
      after = fixGrammarOnly(before);
    }

    const citedRaw = [...factIdsForTarget(targetId, extractItemIdFromTarget(targetId)), ...factIdsMentionedIn(after || before, ledger), ...factIdsMentionedIn(before, ledger)];
    const cited = validSubset(citedRaw, ledger);
    if (targetId === 'summary') {
      // Summary can reference multiple ledger facts — cite every fact that backs words/numbers in summary.
      const more = ledger.filter((f) => f.text && after.toLowerCase().includes(f.value.toLowerCase())).map((f) => f.id);
      cited.push(...more);
    }
    const uniqueCited = validSubset(cited, ledger);
    suggestions.push({
      id: `${targetId}-${suggestions.length + 1}`,
      targetId,
      title: targetId === 'summary' ? 'Professional summary' : 'Resume bullet',
      before,
      after: after || before,
      factIds: uniqueCited.length ? uniqueCited : ledger.slice(0, 1).map((f) => f.id),
      warnings: [],
      questions: [],
    });
  };

  if (task === 'summary') {
    makeForTarget('summary', input.instruction === 'improve_existing' && content.summary.trim() ? 'rewrite' : 'summary');
  } else if (task === 'bullets') {
    const target = input.fieldId || null;
    if (target) {
      const before = getEditableTargetText(content, target) ?? '';
      if (!before.trim()) {
        questions.push('Write down what you personally did in this role or project (the task, how you did it, and a real result if you have one).');
      } else {
        makeForTarget(target, 'bullet');
      }
    } else {
      const bulletTargets: string[] = [];
      for (const item of content.experience) item.bullets.forEach((b, i) => { if (b.trim()) bulletTargets.push(`exp:${item.id}:b:${i}`); });
      for (const p of content.projects) p.bullets.forEach((b, i) => { if (b.trim()) bulletTargets.push(`proj:${p.id}:b:${i}`); });
      for (const t of bulletTargets.slice(0, 4)) makeForTarget(t, 'bullet');
      if (bulletTargets.length === 0) questions.push('Add 2–3 bullets describing what you really did in a job, internship or project first, and I can help polish them.');
    }
  } else if (task === 'grammar') {
    const target = input.fieldId || 'summary';
    if (getEditableTargetText(content, target) !== null) makeForTarget(target, 'grammar');
  } else if (task === 'rewrite') {
    const target = input.fieldId || 'summary';
    if (getEditableTargetText(content, target) !== null) makeForTarget(target, content.summary.trim() && target === 'summary' ? 'rewrite' : 'bullet');
  }

  const recommendedSkills: Array<{ skill: string; question: string }> = [];
  if ((task === 'jd_tailor' || task === 'skills') && jd.trim()) {
    const kws = fallbackSkillKeywords(jd);
    for (const kw of kws) {
      if (recommendedSkills.length >= 12) break;
      const alreadyHave = keywordOrSynonymAppears(
        [...content.technicalSkills, ...content.softSkills].join(' | ') + ' ' + content.experience.map((e) => e.bullets.join(' ')).join(' ') + ' ' + content.projects.map((p) => `${p.techStack} ${p.bullets.join(' ')}`).join(' '),
        kw,
      );
      const alreadyRec = recommendedSkills.some((r) => canonicalKeyword(r.skill) === canonicalKeyword(kw) || normalizeKeyword(r.skill) === normalizeKeyword(kw));
      if (!alreadyHave && !alreadyRec) {
        recommendedSkills.push({ skill: kw, question: `Do you have this skill: ${kw}? Only confirm if you can discuss real work you did with it.` });
      }
    }
    if (task === 'jd_tailor') {
      if (content.summary.trim()) makeForTarget('summary', 'rewrite');
      const candidates: string[] = [];
      for (const item of content.experience) item.bullets.forEach((b, i) => { if (b.trim()) candidates.push(`exp:${item.id}:b:${i}`); });
      for (const p of content.projects) p.bullets.forEach((b, i) => { if (b.trim()) candidates.push(`proj:${p.id}:b:${i}`); });
      for (const t of candidates.slice(0, 6)) makeForTarget(t, 'bullet');
      if (recommendedSkills.length > 0) {
        questions.push(`${recommendedSkills.slice(0, 5).map((r) => r.skill).join(', ')} appear in the job description but are not in your resume yet. Only add any of them if you genuinely have them.`);
      }
    }
  }

  return { suggestions, recommendedSkills, questions };
}

function extractItemIdFromTarget(targetId: string): string | undefined {
  const parts = targetId.split(':');
  return parts.length >= 2 ? parts[1] : undefined;
}
