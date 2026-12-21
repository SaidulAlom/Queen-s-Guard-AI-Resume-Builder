import {
  BUILTIN_SECTION_LABELS,
  BUILTIN_SECTION_KEYS,
  type ResumeContent,
  type ResumeDesign,
  type BuiltinSectionKey,
} from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';

export type BlockItem =
  | { id: string; kind: 'text'; text: string }
  | {
      id: string;
      kind: 'entry';
      heading: string;
      subheading?: string;
      dateText?: string;
      metaText?: string;
      bullets: string[];
      url?: string;
    }
  | { id: string; kind: 'tags'; tags: string[]; textForm: string };

export interface SectionBlock {
  key: string;
  type: string;
  title: string;
  items: BlockItem[];
  pageBreakBefore: boolean;
}

export interface ResumeBlocks {
  header: { name: string; headline: string; contactLine: string; links: string[] };
  main: SectionBlock[];
  sidebar: SectionBlock[];
  isTwoColumn: boolean;
  sideOnLeft: boolean;
  mainWidthFraction: number;
}

const clean = (v: string | undefined) => (v ?? '').trim();

function dateRange(start: string, end: string, current: boolean): string {
  const s = clean(start);
  const e = current ? 'Present' : clean(end);
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

function hasAny(values: string[]): boolean {
  return values.some((v) => clean(v).length > 0);
}

function titleCaseHeading(key: string): string {
  const known = BUILTIN_SECTION_LABELS[key as BuiltinSectionKey];
  if (known) return key === 'technicalSkills' ? 'Skills' : known;
  return key.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildResumeBlocks(
  content: ResumeContent,
  template: TemplateDefinition,
  design: ResumeDesign,
  options: { showEmpty?: boolean } = {},
): ResumeBlocks {
  const showEmpty = options.showEmpty ?? false;
  const hidden = new Set(content.hiddenSections);
  const sidebarSet = new Set(template.layout === 'single' ? [] : template.config.sidebarKeys);
  const order = [...content.sectionOrder];

  const makeSection = (key: string): SectionBlock | null => {
    if (hidden.has(key)) return null;
    const pageBreakBefore = design.pageBreakBefore.includes(key);
    if (key === 'summary') {
      const text = clean(content.summary);
      if (!text && !showEmpty) return null;
      return { key, type: 'summary', title: titleCaseHeading(key), items: text ? [{ id: 'summary-text', kind: 'text', text }] : [], pageBreakBefore };
    }

    let title = key.startsWith('custom:') ? 'Additional' : titleCaseHeading(key);
    let items: BlockItem[] = [];

    if (key === 'experience' || key === 'internships' || key === 'volunteer') {
      const source = key === 'experience' ? content.experience : key === 'internships' ? content.internships : content.volunteer;
      items = source.flatMap((item) => {
        if (!hasAny([item.role, item.company, item.location, ...item.bullets])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.role) || (showEmpty ? 'Job title' : ''),
          subheading: clean(item.company),
          dateText: dateRange(item.startDate, item.endDate, item.current),
          metaText: clean(item.location),
          bullets: item.bullets.map(clean).filter(Boolean),
        }];
      });
    } else if (key === 'education') {
      items = content.education.flatMap((item) => {
        if (!hasAny([item.degree, item.institution, item.fieldOfStudy, item.grade, ...item.bullets])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.degree) || (showEmpty ? 'Qualification' : ''),
          subheading: [clean(item.institution), clean(item.fieldOfStudy)].filter(Boolean).join(', '),
          dateText: dateRange(item.startDate, item.endDate, false),
          metaText: [clean(item.location), clean(item.grade) ? `Grade: ${clean(item.grade)}` : ''].filter(Boolean).join(' · '),
          bullets: item.bullets.map(clean).filter(Boolean),
        }];
      });
    } else if (key === 'projects') {
      items = content.projects.flatMap((item) => {
        if (!hasAny([item.name, item.techStack, ...item.bullets])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.name) || (showEmpty ? 'Project name' : ''),
          subheading: clean(item.techStack),
          dateText: dateRange(item.startDate, item.endDate, false),
          metaText: clean(item.url),
          bullets: item.bullets.map(clean).filter(Boolean),
          url: clean(item.url) || undefined,
        }];
      });
    } else if (key === 'certifications') {
      items = content.certifications.flatMap((item) => {
        if (!hasAny([item.name, item.issuer])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.name),
          subheading: clean(item.issuer),
          dateText: clean(item.date),
          metaText: item.credentialId.trim() ? `Credential ID: ${clean(item.credentialId)}` : clean(item.url),
          bullets: [],
          url: clean(item.url) || undefined,
        }];
      });
    } else if (key === 'achievements') {
      items = content.achievements.flatMap((item) => {
        if (!hasAny([item.title, item.description])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.title),
          dateText: clean(item.date),
          metaText: '',
          bullets: clean(item.description) ? [clean(item.description)] : [],
        }];
      });
    } else if (key === 'languages') {
      items = content.languages.flatMap((item) => {
        if (!clean(item.name)) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.name),
          subheading: clean(item.proficiency),
          dateText: '',
          metaText: '',
          bullets: [],
        }];
      });
      if (template.layout !== 'single') {
        // In sidebars, languages still use compact entries.
      }
    } else if (key === 'publications') {
      items = content.publications.flatMap((item, index) => {
        if (!hasAny([item.title, item.publisher, item.summary])) return [];
        const prefix = template.slug === 'academic' ? `[${index + 1}] ` : '';
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: `${prefix}${clean(item.title)}`,
          subheading: clean(item.publisher),
          dateText: clean(item.date),
          metaText: clean(item.url),
          bullets: clean(item.summary) ? [clean(item.summary)] : [],
        }];
      });
    } else if (key === 'technicalSkills' || key === 'softSkills') {
      const tags = (key === 'technicalSkills' ? content.technicalSkills : content.softSkills).map(clean).filter(Boolean);
      if (!tags.length) return showEmpty ? { key, type: key, title: title === 'Skills' ? 'Skills' : title, items: [], pageBreakBefore } : null;
      return {
        key, type: key, title: key === 'technicalSkills' ? 'Skills' : title, pageBreakBefore,
        items: [{ id: `${key}-list`, kind: 'tags', tags, textForm: tags.join('  •  ') }],
      };
    } else if (key.startsWith('custom:')) {
      const custom = content.customSections.find((c) => `custom:${c.id}` === key);
      if (!custom) return null;
      title = custom.title;
      items = custom.items.flatMap((item) => {
        if (!hasAny([item.heading, item.subheading, item.description, ...item.bullets])) return [];
        return [{
          id: item.id,
          kind: 'entry' as const,
          heading: clean(item.heading),
          subheading: clean(item.subheading),
          dateText: clean(item.dateRange),
          metaText: '',
          bullets: [...(clean(item.description) ? [clean(item.description)] : []), ...item.bullets.map(clean).filter(Boolean)],
        }];
      });
    } else {
      return null;
    }

    if (!items.length && !showEmpty) return null;
    return { key, type: key, title, items, pageBreakBefore };
  };

  const main: SectionBlock[] = [];
  const sidebar: SectionBlock[] = [];
  for (const key of order) {
    if (!BUILTIN_SECTION_KEYS.includes(key as BuiltinSectionKey) && !key.startsWith('custom:')) continue;
    const block = makeSection(key);
    if (!block) continue;
    if (sidebarSet.has(key)) sidebar.push(block);
    else main.push(block);
  }

  // Sidebar order respects the template's intended priority while still allowing user reorder within the rail.
  const sidebarOrderPref = template.config.sidebarOrder;
  sidebar.sort((a, b) => {
    const ia = sidebarOrderPref.indexOf(a.key);
    const ib = sidebarOrderPref.indexOf(b.key);
    const aOrder = ia === -1 ? 99 : ia;
    const bOrder = ib === -1 ? 99 : ib;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return order.indexOf(a.key) - order.indexOf(b.key);
  });

  const isTwoColumn = template.layout !== 'single';
  const links = [content.personal.website, content.personal.linkedin, content.personal.github].map(clean).filter(Boolean);
  const contactLine = [
    content.personal.email,
    content.personal.phone,
    content.personal.location,
    content.personal.website,
    content.personal.linkedin,
    content.personal.github,
  ].map(clean).filter(Boolean).join('  |  ');

  return {
    header: {
      name: clean(content.personal.fullName) || (showEmpty ? 'Your Name' : ''),
      headline: clean(content.personal.headline),
      contactLine,
      links,
    },
    main,
    sidebar,
    isTwoColumn,
    sideOnLeft: template.layout === 'sidebar-left' || template.layout === 'two-column',
    mainWidthFraction: template.slug === 'two-column-balance' ? 0.65 : template.slug === 'modern' ? 0.68 : 0.64,
  };
}
