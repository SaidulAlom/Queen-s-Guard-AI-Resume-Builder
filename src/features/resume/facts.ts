import type { ResumeContent } from './schema';

export type FactType =
  | 'headline' | 'employer' | 'title' | 'date' | 'degree' | 'institution' | 'metric'
  | 'skill' | 'certificate' | 'project' | 'achievement' | 'language' | 'publication' | 'summary' | 'custom';

export interface FactRecord {
  id: string; // stable fact_key used by AI citations and DB facts.fact_key
  type: FactType;
  text: string; // concise prompt context including parent context where relevant
  value: string; // primary raw value for facts.value JSONB
  label: string;
  confirmed: boolean;
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function compactContext(parts: Array<string | undefined>): string {
  return parts.map(clean).filter(Boolean).join(' | ');
}

export interface LedgerOptions {
  importedUnconfirmed?: boolean;
}

export function buildFactLedger(content: ResumeContent, options: LedgerOptions = {}): FactRecord[] {
  const facts: FactRecord[] = [];
  const confirmed = !options.importedUnconfirmed;
  const push = (id: string, type: FactType, text: string, value: string, label: string) => {
    if (!clean(text)) return;
    facts.push({ id, type, text, value: value || text, label, confirmed });
  };

  const p = content.personal;
  if (clean(p.headline)) push('personal:headline', 'headline', clean(p.headline), clean(p.headline), 'Headline');
  if (clean(content.summary)) push('summary', 'summary', clean(content.summary), clean(content.summary), 'Summary');

  const addWork = (items: ResumeContent['experience'], prefix: string, noun: string) => {
    items.forEach((item, idx) => {
      const context = compactContext([item.role, item.company, item.startDate, item.endDate]);
      if (item.company) push(`${prefix}:${item.id}:company`, 'employer', `${item.company} (${context})`, item.company, `${noun} ${idx + 1} organisation`);
      if (item.role) push(`${prefix}:${item.id}:role`, 'title', `${item.role} at ${item.company || 'listed organisation'} (${item.startDate} ${item.endDate})`, item.role, `${noun} ${idx + 1} role`);
      if (item.startDate || item.endDate) {
        push(`${prefix}:${item.id}:dates`, 'date', `${item.startDate || ''} ${item.endDate || ''} (${context})`.trim(), `${item.startDate} ${item.endDate}`, `${noun} ${idx + 1} dates`);
      }
      item.bullets.forEach((b, bi) => {
        if (clean(b)) push(`${prefix}:${item.id}:b:${bi}`, /\d/.test(b) ? 'metric' : 'title', `${context}: ${clean(b)}`, clean(b), `${noun} bullet`);
      });
    });
  };
  addWork(content.experience, 'exp', 'Work');
  addWork(content.internships, 'intern', 'Internship');
  addWork(content.volunteer, 'vol', 'Volunteer');

  content.education.forEach((e, i) => {
    const ctx = compactContext([e.degree, e.fieldOfStudy, e.institution, e.startDate, e.endDate, e.grade]);
    if (e.degree || e.fieldOfStudy) push(`edu:${e.id}:degree`, 'degree', `${clean(e.degree)} ${clean(e.fieldOfStudy)} at ${clean(e.institution)} (${ctx})`, clean(`${e.degree} ${e.fieldOfStudy}`).trim(), `Education ${i + 1} degree`);
    if (e.institution) push(`edu:${e.id}:school`, 'institution', ctx, e.institution, `Education ${i + 1} institution`);
    if (e.grade) push(`edu:${e.id}:grade`, 'metric', `${e.grade} for ${ctx}`, e.grade, `Education ${i + 1} grade/score`);
    e.bullets.forEach((b, bi) => {
      if (clean(b)) push(`edu:${e.id}:b:${bi}`, /\d/.test(b) ? 'metric' : 'custom', `${ctx}: ${clean(b)}`, clean(b), `Education highlight`);
    });
  });

  content.technicalSkills.forEach((s, i) => {
    if (clean(s)) push(`skill:tech:${i}`, 'skill', clean(s), clean(s), 'Technical skill');
  });
  content.softSkills.forEach((s, i) => {
    if (clean(s)) push(`skill:soft:${i}`, 'skill', clean(s), clean(s), 'Soft skill');
  });

  content.projects.forEach((p, i) => {
    const ctx = compactContext([p.name, p.techStack]);
    if (p.name) push(`proj:${p.id}:name`, 'project', ctx, p.name, `Project ${i + 1}`);
    p.bullets.forEach((b, bi) => {
      if (clean(b)) push(`proj:${p.id}:b:${bi}`, /\d/.test(b) ? 'metric' : 'project', `${ctx}: ${clean(b)}`, clean(b), 'Project detail');
    });
  });

  content.certifications.forEach((c, i) => {
    if (c.name || c.issuer) push(`cert:${c.id}`, 'certificate', compactContext([c.name, c.issuer, c.date]), clean(c.name), `Certification ${i + 1}`);
  });
  content.achievements.forEach((a) => {
    if (a.title || a.description) push(`ach:${a.id}`, 'achievement', compactContext([a.title, a.description, a.date]), clean(`${a.title} ${a.description}`).trim(), 'Achievement');
  });
  content.languages.forEach((l) => {
    if (l.name) push(`lang:${l.id}`, 'language', `${clean(l.name)} — ${clean(l.proficiency)}`, clean(l.name), 'Language');
  });
  content.publications.forEach((pub) => {
    if (pub.title) push(`pub:${pub.id}`, 'publication', compactContext([pub.title, pub.publisher, pub.date, pub.summary]), pub.title, 'Publication');
  });
  content.customSections.forEach((cs) => {
    cs.items.forEach((it) => {
      if (it.heading || it.description || it.bullets.length) {
        const ctx = compactContext([cs.title, it.heading, it.subheading, it.dateRange]);
        it.bullets.forEach((b, bi) => {
          if (clean(b)) push(`cus:${cs.id}:${it.id}:b:${bi}`, /\d/.test(b) ? 'metric' : 'custom', `${ctx}: ${clean(b)}`, clean(b), cs.title);
        });
        if (!it.bullets.length) push(`cus:${cs.id}:${it.id}:desc`, 'custom', `${ctx}: ${clean(it.description)}`, it.description || it.heading, cs.title);
      }
    });
  });
  return facts;
}

export type ExperienceGroupKey = 'experience' | 'internships' | 'volunteer';
const EXPERIENCE_PREFIX_MAP: Record<string, ExperienceGroupKey> = {
  exp: 'experience',
  intern: 'internships',
  vol: 'volunteer',
};

function groupFromKey(group: string): ExperienceGroupKey | null {
  return EXPERIENCE_PREFIX_MAP[group] ?? null;
}

export function getEditableTargetText(content: ResumeContent, targetId: string): string | null {
  if (targetId === 'summary') return content.summary;
  const expMatch = /^(exp|intern|vol):([A-Za-z0-9-]+):(b|bullet):(\d+)$/.exec(targetId);
  if (expMatch) {
    const group = groupFromKey(expMatch[1] ?? '');
    const index = Number(expMatch[4]);
    const items = group ? content[group] : [];
    const item = items.find((i) => i.id === expMatch[2]) ?? items[index];
    return item?.bullets[index] ?? null;
  }
  const projMatch = /^proj:([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (projMatch) {
    const index = Number(projMatch[2]);
    const item = content.projects.find((p) => p.id === projMatch[1]) ?? content.projects[index];
    return item?.bullets[index] ?? null;
  }
  const eduMatch = /^edu:([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (eduMatch) {
    const index = Number(eduMatch[3]);
    const item = content.education.find((e) => e.id === eduMatch[2]);
    return item?.bullets[index] ?? null;
  }
  const cusMatch = /^cus:([A-Za-z0-9-]+):([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (cusMatch) {
    const section = content.customSections.find((c) => c.id === cusMatch[1]);
    const item = section?.items.find((i) => i.id === cusMatch[2]);
    return item?.bullets[Number(cusMatch[3])] ?? null;
  }
  if (targetId.startsWith('skillLabel:')) {
    return content.personal.headline;
  }
  return null;
}

export function getTargetLabel(content: ResumeContent, targetId: string): string {
  if (targetId === 'summary') return 'Professional summary';
  const expMatch = /^(exp|intern|vol):([A-Za-z0-9-]+):(b|bullet):(\d+)$/.exec(targetId);
  if (expMatch) {
    const group = groupFromKey(expMatch[1] ?? '');
    const list = group ? content[group] : [];
    const item = list.find((i) => i.id === expMatch[2]);
    return `${item?.role || item?.company || 'Entry'} · bullet ${Number(expMatch[4]) + 1}`;
  }
  if (targetId.startsWith('proj:')) {
    const item = content.projects.find((p) => targetId.includes(p.id));
    return `${item?.name || 'Project'} · bullet`;
  }
  if (targetId.startsWith('cus:')) return 'Custom section · bullet';
  return 'Resume text';
}

export function applySuggestionToContent(content: ResumeContent, targetId: string, suggestedText: string): ResumeContent {
  const text = suggestedText.trim();
  if (!text) return content;
  const next = structuredClone(content);
  if (targetId === 'summary') {
    next.summary = text;
    return next;
  }
  const expMatch = /^(exp|intern|vol):([A-Za-z0-9-]+):(b|bullet):(\d+)$/.exec(targetId);
  if (expMatch) {
    const group = groupFromKey(expMatch[1] ?? '');
    const index = Number(expMatch[4]);
    const items = group ? next[group] : [];
    const item = items.find((i) => i.id === expMatch[2]) ?? items[index];
    if (item?.bullets[index] !== undefined) item.bullets[index] = text;
    return next;
  }
  const projMatch = /^proj:([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (projMatch) {
    const item = next.projects.find((p) => p.id === projMatch[1]) ?? next.projects[Number(projMatch[2])];
    if (item?.bullets[Number(projMatch[2])] !== undefined) item.bullets[Number(projMatch[2])] = text;
    return next;
  }
  const eduMatch = /^edu:([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (eduMatch) {
    const item = next.education.find((e) => e.id === eduMatch[2]);
    if (item?.bullets[Number(eduMatch[3])] !== undefined) item.bullets[Number(eduMatch[3])] = text;
    return next;
  }
  const cusMatch = /^cus:([A-Za-z0-9-]+):([A-Za-z0-9-]+):b:(\d+)$/.exec(targetId);
  if (cusMatch) {
    const item = next.customSections.find((c) => c.id === cusMatch[1])?.items.find((i) => i.id === cusMatch[2]);
    const idx = Number(cusMatch[3]);
    if (item && item.bullets[idx] !== undefined) item.bullets[idx] = text;
  }
  return next;
}

export function addConfirmedSkill(content: ResumeContent, skill: string, kind: 'technicalSkills' | 'softSkills' = 'technicalSkills'): ResumeContent {
  const cleanSkill = skill.trim().slice(0, 70);
  if (!cleanSkill) return content;
  const existing = content[kind];
  if (existing.some((s) => s.toLowerCase() === cleanSkill.toLowerCase())) return content;
  return { ...content, [kind]: [...existing, cleanSkill] };
}

export function findAllPlaceholders(content: ResumeContent): string[] {
  const paths: string[] = [];
  const pattern = /\[(?:add|insert|tbd|todo|fill|your metric)[^\]]*\]/i;
  const check = (value: string, path: string) => {
    if (pattern.test(value)) paths.push(path);
  };
  check(content.summary, 'summary');
  for (const [k, v] of Object.entries(content.personal)) if (typeof v === 'string') check(v, `personal.${k}`);
  const walkList = (items: Array<{ id: string; bullets?: string[]; [key: string]: unknown }>, label: string) => {
    items.forEach((it, idx) => {
      for (const [key, val] of Object.entries(it)) {
        if (typeof val === 'string') check(val, `${label}[${idx}].${key}`);
      }
      it.bullets?.forEach((b, bi) => check(b, `${label}[${idx}].bullets[${bi}]`));
    });
  };
  walkList(content.experience, 'experience');
  walkList(content.internships, 'internships');
  walkList(content.volunteer, 'volunteer');
  walkList(content.education, 'education');
  walkList(content.projects, 'projects');
  content.customSections.forEach((cs) => walkList(cs.items, `custom.${cs.id}`));
  content.achievements.forEach((a, i) => check(a.description, `achievements[${i}].description`));
  content.publications.forEach((p, i) => check(p.summary, `publications[${i}].summary`));
  return paths;
}
