import catalogSeed from '@/lib/catalog/catalog.json';
import type { ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition, TemplateConfig } from './types';

export const TEMPLATE_CATALOG: TemplateDefinition[] = catalogSeed.templates.map((raw) => ({
  ...raw,
  layout: raw.layout as TemplateDefinition['layout'],
  class: raw.class as TemplateDefinition['class'],
  tier: raw.tier as TemplateDefinition['tier'],
  config: {
    fontFamily: raw.config.fontFamily as TemplateConfig['fontFamily'],
    defaultAccent: raw.config.defaultAccent,
    defaultOrder: raw.config.defaultOrder,
    sidebarOrder: raw.config.sidebarOrder ?? [],
    sidebarKeys: (raw.config.sidebarKeys ?? []) as string[],
    skillsAsLines: raw.config.skillsAsLines ?? false,
    leadershipSummary: raw.config.leadershipSummary ?? false,
  },
}));

export function getTemplateBySlug(slug: string): TemplateDefinition | undefined {
  return TEMPLATE_CATALOG.find((t) => t.slug === slug);
}

export function getTemplateById(id: string): TemplateDefinition | undefined {
  return TEMPLATE_CATALOG.find((t) => t.id === id);
}

export function createDefaultDesign(templateSlug = 'ats-classic'): ResumeDesign {
  const template = getTemplateBySlug(templateSlug) ?? TEMPLATE_CATALOG[0]!;
  return {
    templateSlug: template.slug,
    fontFamily: template.config.fontFamily,
    accentColor: template.config.defaultAccent,
    fontSize: template.slug === 'single-column-plus' ? 9.5 : 10,
    marginMm: template.slug === 'minimalist' ? 20 : template.slug === 'single-column-plus' ? 13 : 16,
    spacing: template.slug === 'minimalist' ? 'relaxed' : template.slug === 'single-column-plus' ? 'compact' : 'comfortable',
    lineHeight: template.slug === 'minimalist' ? 1.42 : template.slug === 'single-column-plus' ? 1.18 : 1.3,
    density: 1,
    pageBreakBefore: [],
  };
}

export function orderForTemplate(template: TemplateDefinition, flowOrder?: string[]): string[] {
  const ordered: string[] = [...(flowOrder ?? [])];
  for (const key of template.config.defaultOrder) if (!ordered.includes(key)) ordered.push(key);
  return ordered;
}
