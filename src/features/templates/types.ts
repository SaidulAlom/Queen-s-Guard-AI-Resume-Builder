import type { ResumeDesign } from '@/features/resume/schema';

export interface TemplateConfig {
  fontFamily: 'sans' | 'serif';
  defaultAccent: string;
  defaultOrder: string[];
  sidebarOrder: string[];
  sidebarKeys: string[];
  skillsAsLines?: boolean;
  leadershipSummary?: boolean;
}

export interface TemplateDefinition {
  id: string;
  slug: string;
  name: string;
  class: 'ATS' | 'Visual';
  layout: 'single' | 'sidebar-left' | 'sidebar-right' | 'two-column';
  tier: 'free' | 'pro';
  tagline: string;
  bestForLabel: string;
  description: string;
  isMvp: boolean;
  sortOrder: number;
  active: boolean;
  bestFor: string[];
  config: TemplateConfig;
}

export interface ResumeDatabaseRow {
  id: string;
  user_id: string;
  title: string;
  template_id: string;
  content: unknown;
  design: unknown;
  paper: 'A4' | 'Letter';
  language: string;
  version: number;
  parent_id: string | null;
  is_primary: boolean;
  last_downloaded_at: string | null;
  last_edited_at: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  resume_templates?: { slug: string; name: string; tier: 'free' | 'pro'; class: 'ATS' | 'Visual' } | null;
}

export interface ResumeWithMeta {
  id: string;
  title: string;
  content: import('@/features/resume/schema').ResumeContent;
  design: ResumeDesign;
  paper: 'A4' | 'Letter';
  version: number;
  parentId: string | null;
  templateId: string;
  templateSlug: string;
  templateName: string;
  templateTier: 'free' | 'pro';
  templateClass: 'ATS' | 'Visual';
  deletedAt: string | null;
  lastDownloadedAt: string | null;
  lastEditedAt: string;
  createdAt: string;
  updatedAt: string;
}
