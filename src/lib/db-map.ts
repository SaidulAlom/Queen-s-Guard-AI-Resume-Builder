import { getTemplateBySlug, createDefaultDesign } from '@/features/templates/catalog';
import type { TemplateDefinition } from '@/features/templates/types';
import type { DbTemplateRow } from '@/lib/settings';
import type { ResumeDesign, ResumeContent } from '@/features/resume/schema';
import { parseResumeContent, parseResumeDesign, ensureSectionOrder } from '@/features/resume/schema';
import type { ResumeWithMeta, ResumeDatabaseRow } from '@/features/templates/types';

export function dbTemplateToDefinition(row: Pick<DbTemplateRow, 'id' | 'slug' | 'name' | 'class' | 'layout' | 'tier' | 'tagline' | 'description' | 'best_for' | 'config' | 'sort_order' | 'active'>): TemplateDefinition {
  const fallback = getTemplateBySlug(row.slug);
  const cfg = (row.config && typeof row.config === 'object' ? row.config : {}) as Partial<TemplateDefinition['config']>;
  const mergedOrder = Array.isArray(cfg.defaultOrder) && cfg.defaultOrder.length > 0 ? cfg.defaultOrder : (fallback?.config.defaultOrder ?? []);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name || fallback?.name || row.slug,
    class: row.class ?? fallback?.class ?? 'ATS',
    layout: (row.layout as TemplateDefinition['layout']) || fallback?.layout || 'single',
    tier: row.tier ?? fallback?.tier ?? 'free',
    tagline: row.tagline || fallback?.tagline || '',
    bestForLabel: fallback?.bestForLabel || (row.best_for ?? []).join(', '),
    description: row.description || fallback?.description || '',
    isMvp: fallback?.isMvp ?? true,
    sortOrder: row.sort_order ?? fallback?.sortOrder ?? 0,
    active: Boolean(row.active),
    bestFor: Array.isArray(row.best_for) && row.best_for.length ? row.best_for : fallback?.bestFor ?? [],
    config: {
      fontFamily: (cfg.fontFamily ?? fallback?.config.fontFamily ?? 'sans') as TemplateDefinition['config']['fontFamily'],
      defaultAccent: cfg.defaultAccent || fallback?.config.defaultAccent || '#1D4ED8',
      defaultOrder: mergedOrder,
      sidebarOrder: Array.isArray(cfg.sidebarOrder) ? cfg.sidebarOrder : (fallback?.config.sidebarOrder ?? []),
      sidebarKeys: Array.isArray(cfg.sidebarKeys) ? cfg.sidebarKeys : (fallback?.config.sidebarKeys ?? []),
      skillsAsLines: cfg.skillsAsLines ?? fallback?.config.skillsAsLines ?? false,
      leadershipSummary: cfg.leadershipSummary ?? fallback?.config.leadershipSummary ?? false,
    },
  };
}

export function mapDbResumeRow(row: ResumeDatabaseRow, templateMeta: { id?: string; slug: string; name: string; tier: 'free' | 'pro'; class: 'ATS' | 'Visual' }): ResumeWithMeta {
  const content: ResumeContent = ensureSectionOrder(parseResumeContent(row.content));
  const rawDesign = parseResumeDesign(row.design);
  const design: ResumeDesign = { ...createDefaultDesign(templateMeta.slug || 'ats-classic'), ...rawDesign, templateSlug: rawDesign.templateSlug || templateMeta.slug };
  return {
    id: row.id,
    title: row.title,
    content,
    design,
    paper: row.paper === 'Letter' ? 'Letter' : 'A4',
    version: row.version,
    parentId: row.parent_id,
    templateId: row.template_id,
    templateSlug: design.templateSlug || templateMeta.slug,
    templateName: templateMeta.name,
    templateTier: templateMeta.tier,
    templateClass: templateMeta.class,
    deletedAt: row.deleted_at,
    lastDownloadedAt: row.last_downloaded_at,
    lastEditedAt: row.last_edited_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
