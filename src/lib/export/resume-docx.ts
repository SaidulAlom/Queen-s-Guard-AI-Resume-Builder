import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
} from 'docx';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';
import { MM_TO_PT } from '@/features/resume/pagination';
import { buildLinearSections } from './shared';

function stripUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export async function buildResumeDocx(input: {
  title: string;
  content: ResumeContent;
  design: ResumeDesign;
  template: TemplateDefinition;
  paper: 'A4' | 'Letter';
}): Promise<Buffer> {
  const { content, design, paper } = input;
  const font = design.fontFamily === 'serif' ? 'Georgia' : 'Inter';
  const sizeHalfPt = Math.round(design.fontSize * 2);
  const accentHex = design.accentColor.replace('#', '').toUpperCase();
  const spacingLine = Math.round(240 * design.lineHeight);
  const afterPt = design.spacing === 'compact' ? 40 : design.spacing === 'relaxed' ? 110 : 75;
  const marginTwip = Math.round(design.marginMm * 56.6929);

  const pageWidthTwip = paper === 'Letter' ? Math.round(215.9 * 56.6929) : Math.round(210 * 56.6929);
  const pageHeightTwip = paper === 'Letter' ? Math.round(279.4 * 56.6929) : Math.round(297 * 56.6929);

  const children: Paragraph[] = [];
  const p = content.personal;
  children.push(
    new Paragraph({
      spacing: { after: 60 },
      children: [new TextRun({ text: p.fullName || 'Your Name', bold: true, size: Math.round(sizeHalfPt * 1.95), color: '0F172A', font })],
    }),
  );
  if (p.headline.trim()) {
    children.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: p.headline, bold: true, size: sizeHalfPt + 2, color: accentHex, font })] }));
  }
  const contactParts = [p.email, p.phone, p.location, p.website, p.linkedin, p.github].map((s) => s.trim()).filter(Boolean);
  if (contactParts.length) {
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: accentHex, space: 6 } },
        children: [new TextRun({ text: contactParts.map(stripUrl).join('  |  '), size: sizeHalfPt - 2, color: '334155', font })],
      }),
    );
  }

  const sections = buildLinearSections(content, input.template, design);
  for (const section of sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        keepNext: true,
        spacing: { before: 160, after: 80 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 3 } },
        children: [new TextRun({ text: section.title, bold: true, size: sizeHalfPt + 2, color: accentHex, font })],
      }),
    );
    for (const item of section.items) {
      if (item.kind === 'text') {
        for (const line of item.text.split(/\n+/).map((s) => s.trim()).filter(Boolean)) {
          children.push(new Paragraph({ spacing: { after: afterPt, line: spacingLine }, children: [new TextRun({ text: line, size: sizeHalfPt, font })] }));
        }
      } else if (item.kind === 'tags') {
        children.push(
          new Paragraph({
            spacing: { after: afterPt, line: spacingLine },
            children: [new TextRun({ text: item.tags.join('  •  '), size: sizeHalfPt, font })],
          }),
        );
      } else {
        children.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 60, after: 20, line: spacingLine },
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
            children: [
              new TextRun({ text: item.heading, bold: true, size: sizeHalfPt, font }),
              ...(item.dateText ? [new TextRun({ text: `\t${item.dateText}`, size: sizeHalfPt - 2, color: '475569', font })] : []),
            ],
          }),
        );
        if (item.subheading || item.metaText) {
          const sub = [item.subheading, item.metaText].map((s) => (s ?? '').trim()).filter(Boolean).join('  ·  ');
          children.push(
            new Paragraph({
              keepNext: item.bullets.length > 0,
              spacing: { after: 30, line: spacingLine },
              children: [new TextRun({ text: sub, size: sizeHalfPt, color: accentHex, font })],
            }),
          );
        }
        for (const b of item.bullets.filter(Boolean)) {
          children.push(
            new Paragraph({
              numbering: { reference: 'resume-bullets', level: 0 },
              spacing: { after: Math.round(afterPt * 0.45), line: spacingLine },
              children: [new TextRun({ text: b, size: sizeHalfPt, font })],
            }),
          );
        }
      }
    }
  }

  const doc = new Document({
    creator: 'QueensGuard.tech Resume AI',
    title: input.title || `${p.fullName || 'Resume'} — Resume`,
    description: 'Resume generated with QueensGuard.tech',
    styles: {
      default: {
        document: { run: { font, size: sizeHalfPt, color: '1E293B' } },
      },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { size: sizeHalfPt + 2, bold: true, font, color: accentHex },
          paragraph: { spacing: { before: 160, after: 80 } },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'resume-bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 360, hanging: 200 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: pageWidthTwip, height: pageHeightTwip },
            margin: { top: marginTwip, bottom: marginTwip, left: marginTwip, right: marginTwip, header: Math.round(marginTwip / 2), footer: Math.round(marginTwip / 2) },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${p.fullName || ''}  |  Page `, size: 16, color: '64748B', font }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B', font }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B', font }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B', font }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  void MM_TO_PT;
  return Packer.toBuffer(doc);
}
