import { buildResumeBlocks, type SectionBlock } from '@/features/resume/blocks';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';
import { z } from 'zod';

export function buildLinearSections(content: ResumeContent, template: TemplateDefinition, design: ResumeDesign): SectionBlock[] {
  const singleLayoutTemplate: TemplateDefinition = {
    ...template,
    layout: 'single',
    config: { ...template.config, sidebarKeys: [], sidebarOrder: [] },
  };
  const blocks = buildResumeBlocks(content, singleLayoutTemplate, design);
  const mainByKey = new Map(blocks.main.map((b) => [b.key, b]));
  const result: SectionBlock[] = [];
  for (const key of content.sectionOrder) {
    const section = mainByKey.get(key);
    if (section) result.push(section);
  }
  return result;
}

export const coverLetterContentSchema = z.object({
  salutation: z.string().min(1).max(120),
  paragraphs: z.array(z.string().min(20).max(1600)).min(2).max(6),
  closing: z.string().min(1).max(120),
  signature: z.string().min(1).max(160),
});
export type CoverLetterContent = z.infer<typeof coverLetterContentSchema>;

export const COVER_LETTER_STYLES = ['formal', 'friendly', 'confident', 'concise'] as const;
export type CoverLetterStyle = (typeof COVER_LETTER_STYLES)[number];

export function coverLetterPlainText(content: CoverLetterContent, senderBlock?: { name?: string; email?: string; phone?: string; location?: string }): string {
  const headerLines = [senderBlock?.name, senderBlock?.location, senderBlock?.email, senderBlock?.phone].filter(Boolean);
  const parts: string[] = [];
  if (headerLines.length) parts.push(headerLines.join('\n'));
  parts.push(content.salutation);
  parts.push(...content.paragraphs);
  parts.push(`${content.closing}\n${content.signature}`);
  return parts.join('\n\n');
}

export function parseCoverLetterPlainText(text: string, fallbackName = ''): CoverLetterContent {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const salutation = blocks.find((b) => /^dear\b/i.test(b)) ?? 'Dear Hiring Manager,';
  const lastBlock = blocks[blocks.length - 1] ?? '';
  const lastLines = lastBlock.split('\n').map((l) => l.trim()).filter(Boolean);
  const isClosingLast = /^(sincerely|best regards|warm regards|kind regards|regards|thank you)/i.test(lastBlock);
  const closing = isClosingLast ? (lastLines[0] ?? 'Sincerely,').replace(/,?$/i, ',') : 'Sincerely,';
  const signature = isClosingLast && lastLines.length > 1 ? lastLines.slice(1).join(' ') : fallbackName || 'Your Name';
  const bodyParas = blocks.filter((b) => b !== salutation && !(isClosingLast && b === lastBlock));
  const finalParas = bodyParas.length >= 1
    ? bodyParas
    : ['I would welcome the opportunity to discuss how my experience fits this role.'];
  return { salutation, paragraphs: finalParas, closing, signature };
}
