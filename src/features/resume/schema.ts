import { z } from 'zod';
import { newId } from '@/lib/id';

export const BUILTIN_SECTION_KEYS = [
  'summary',
  'experience',
  'projects',
  'education',
  'internships',
  'technicalSkills',
  'softSkills',
  'certifications',
  'achievements',
  'languages',
  'publications',
  'volunteer',
] as const;

export type BuiltinSectionKey = (typeof BUILTIN_SECTION_KEYS)[number];

export const BUILTIN_SECTION_LABELS: Record<BuiltinSectionKey, string> = {
  summary: 'Professional summary',
  experience: 'Work experience',
  projects: 'Projects',
  education: 'Education',
  internships: 'Internships',
  technicalSkills: 'Technical skills',
  softSkills: 'Soft skills',
  certifications: 'Certifications',
  achievements: 'Achievements',
  languages: 'Languages',
  publications: 'Publications',
  volunteer: 'Volunteer experience',
};

const shortText = (max = 180) => z.string().max(max).default('');
const bulletsSchema = z.array(z.string().max(650)).max(25).default([]);

export const personalSchema = z.object({
  fullName: shortText(120),
  headline: shortText(160),
  email: shortText(160),
  phone: shortText(50),
  location: shortText(140),
  website: shortText(250),
  linkedin: shortText(250),
  github: shortText(250),
});
export type PersonalInfo = z.infer<typeof personalSchema>;

export const experienceSchema = z.object({
  id: z.string().min(1).max(80),
  role: shortText(160),
  company: shortText(180),
  location: shortText(140),
  startDate: shortText(40),
  endDate: shortText(40),
  current: z.boolean().default(false),
  bullets: bulletsSchema,
});
export type ExperienceItem = z.infer<typeof experienceSchema>;

export const educationSchema = z.object({
  id: z.string().min(1).max(80),
  degree: shortText(180),
  institution: shortText(200),
  fieldOfStudy: shortText(180),
  location: shortText(140),
  startDate: shortText(40),
  endDate: shortText(40),
  grade: shortText(60),
  bullets: bulletsSchema,
});
export type EducationItem = z.infer<typeof educationSchema>;

export const projectSchema = z.object({
  id: z.string().min(1).max(80),
  name: shortText(180),
  techStack: shortText(220),
  url: shortText(260),
  startDate: shortText(40),
  endDate: shortText(40),
  bullets: bulletsSchema,
});
export type ProjectItem = z.infer<typeof projectSchema>;

export const certificationSchema = z.object({
  id: z.string().min(1).max(80),
  name: shortText(200),
  issuer: shortText(180),
  date: shortText(40),
  url: shortText(260),
  credentialId: shortText(120),
});
export type CertificationItem = z.infer<typeof certificationSchema>;

export const achievementSchema = z.object({
  id: z.string().min(1).max(80),
  title: shortText(200),
  date: shortText(40),
  description: z.string().max(700).default(''),
});
export type AchievementItem = z.infer<typeof achievementSchema>;

export const languageSchema = z.object({
  id: z.string().min(1).max(80),
  name: shortText(80),
  proficiency: shortText(80),
});
export type LanguageItem = z.infer<typeof languageSchema>;

export const publicationSchema = z.object({
  id: z.string().min(1).max(80),
  title: shortText(240),
  publisher: shortText(180),
  date: shortText(40),
  url: shortText(260),
  summary: z.string().max(700).default(''),
});
export type PublicationItem = z.infer<typeof publicationSchema>;

export const customItemSchema = z.object({
  id: z.string().min(1).max(80),
  heading: shortText(200),
  subheading: shortText(200),
  dateRange: shortText(80),
  description: z.string().max(800).default(''),
  bullets: bulletsSchema,
});
export type CustomItem = z.infer<typeof customItemSchema>;

export const customSectionSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(100),
  items: z.array(customItemSchema).max(40).default([]),
});
export type CustomSection = z.infer<typeof customSectionSchema>;

export const DEFAULT_SECTION_ORDER: string[] = [
  'summary',
  'experience',
  'education',
  'projects',
  'internships',
  'technicalSkills',
  'softSkills',
  'certifications',
  'achievements',
  'languages',
  'publications',
  'volunteer',
];

export const resumeContentSchema = z.object({
  personal: personalSchema.default({
    fullName: '', headline: '', email: '', phone: '', location: '', website: '', linkedin: '', github: '',
  }),
  summary: z.string().max(2400).default(''),
  experience: z.array(experienceSchema).max(60).default([]),
  education: z.array(educationSchema).max(40).default([]),
  technicalSkills: z.array(z.string().max(70)).max(100).default([]),
  softSkills: z.array(z.string().max(70)).max(60).default([]),
  projects: z.array(projectSchema).max(60).default([]),
  certifications: z.array(certificationSchema).max(50).default([]),
  internships: z.array(experienceSchema).max(40).default([]),
  achievements: z.array(achievementSchema).max(50).default([]),
  languages: z.array(languageSchema).max(30).default([]),
  publications: z.array(publicationSchema).max(50).default([]),
  volunteer: z.array(experienceSchema).max(30).default([]),
  customSections: z.array(customSectionSchema).max(20).default([]),
  sectionOrder: z.array(z.string().min(1).max(90)).max(80).default(DEFAULT_SECTION_ORDER),
  hiddenSections: z.array(z.string().min(1).max(90)).max(80).default([]),
});
export type ResumeContent = z.infer<typeof resumeContentSchema>;

export const resumeDesignSchema = z.object({
  templateSlug: z.string().min(1).max(80).default('ats-classic'),
  fontFamily: z.enum(['sans', 'serif']).default('sans'),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1D4ED8'),
  fontSize: z.number().min(9).max(12).default(10),
  marginMm: z.number().min(12).max(25).default(16),
  spacing: z.enum(['compact', 'comfortable', 'relaxed']).default('comfortable'),
  lineHeight: z.number().min(1.1).max(1.6).default(1.3),
  density: z.number().min(0.85).max(1.2).default(1),
  pageBreakBefore: z.array(z.string().max(90)).max(60).default([]),
});
export type ResumeDesign = z.infer<typeof resumeDesignSchema>;

export type ResumeFlow = 'fresher' | 'experienced' | 'career_switch' | 'general';

export function createEmptyResumeContent(flow: ResumeFlow = 'general', order?: string[]): ResumeContent {
  const baseOrder =
    order ??
    (flow === 'fresher'
      ? ['summary', 'education', 'projects', 'technicalSkills', 'internships', 'achievements', 'certifications', 'languages', 'volunteer', 'softSkills', 'publications', 'experience']
      : flow === 'career_switch'
        ? ['summary', 'technicalSkills', 'experience', 'projects', 'achievements', 'education', 'certifications', 'internships', 'softSkills', 'languages', 'publications', 'volunteer']
        : flow === 'experienced'
          ? ['summary', 'experience', 'projects', 'achievements', 'technicalSkills', 'education', 'certifications', 'softSkills', 'languages', 'publications', 'volunteer', 'internships']
          : DEFAULT_SECTION_ORDER);
  const sectionOrder = [...baseOrder];
  for (const key of DEFAULT_SECTION_ORDER) if (!sectionOrder.includes(key)) sectionOrder.push(key);
  return {
    personal: { fullName: '', headline: '', email: '', phone: '', location: '', website: '', linkedin: '', github: '' },
    summary: '',
    experience: [],
    education: [],
    technicalSkills: [],
    softSkills: [],
    projects: [],
    certifications: [],
    internships: [],
    achievements: [],
    languages: [],
    publications: [],
    volunteer: [],
    customSections: [],
    sectionOrder,
    hiddenSections: flow === 'fresher' ? ['experience'] : [],
  };
}

export function parseResumeContent(value: unknown): ResumeContent {
  const parsed = resumeContentSchema.parse(value);
  return ensureSectionOrder(parsed);
}

export function safeParseResumeContent(value: unknown): { success: true; data: ResumeContent } | { success: false; error: z.ZodError } {
  const res = resumeContentSchema.safeParse(value);
  if (!res.success) return res;
  return { success: true, data: ensureSectionOrder(res.data) };
}

export function parseResumeDesign(value: unknown): ResumeDesign {
  return resumeDesignSchema.parse(value);
}

export function ensureSectionOrder(content: ResumeContent): ResumeContent {
  const customKeys = content.customSections.map((c) => `custom:${c.id}`);
  const allAllowed = [...BUILTIN_SECTION_KEYS, ...customKeys];
  const seen = new Set<string>();
  const sectionOrder: string[] = [];
  for (const key of content.sectionOrder) {
    if (allAllowed.includes(key) && !seen.has(key)) {
      seen.add(key);
      sectionOrder.push(key);
    }
  }
  for (const key of allAllowed) if (!seen.has(key)) sectionOrder.push(key);
  return { ...content, sectionOrder };
}

export function newExperienceItem(): ExperienceItem {
  return { id: newId(), role: '', company: '', location: '', startDate: '', endDate: '', current: false, bullets: [''] };
}
export function newEducationItem(): EducationItem {
  return { id: newId(), degree: '', institution: '', fieldOfStudy: '', location: '', startDate: '', endDate: '', grade: '', bullets: [] };
}
export function newProjectItem(): ProjectItem {
  return { id: newId(), name: '', techStack: '', url: '', startDate: '', endDate: '', bullets: [''] };
}
export function newCustomSection(title = 'Additional information'): CustomSection {
  return { id: newId(), title: title.trim().slice(0, 100) || 'Additional information', items: [] };
}
