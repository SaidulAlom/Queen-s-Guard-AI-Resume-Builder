import React from 'react';
import { Document as PdfDocument, Page, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { AlignmentType, BorderStyle, Document as DocxDocument, Footer, Packer, Paragraph, PageNumber, TextRun } from 'docx';
import { MM_TO_PT } from '@/features/resume/pagination';
import { ensurePdfFontsRegistered } from './fonts';
import { coverLetterPlainText, type CoverLetterContent } from './shared';

export interface CoverLetterExportInput {
  title: string;
  content: CoverLetterContent;
  paper: 'A4' | 'Letter';
  marginMm?: number;
  sender: { name: string; email: string; phone: string; location: string };
  dateLabel: string;
  recipientBlock?: string;
}

function senderLines(sender: CoverLetterExportInput['sender']): string {
  return [sender.name, sender.location, sender.email, sender.phone].map((s) => s.trim()).filter(Boolean).join('  |  ');
}

export async function buildCoverLetterPdf(input: CoverLetterExportInput): Promise<Buffer> {
  ensurePdfFontsRegistered();
  const marginMm = input.marginMm ?? 22;
  const marginPt = marginMm * MM_TO_PT;
  const size: 'A4' | 'LETTER' = input.paper === 'Letter' ? 'LETTER' : 'A4';
  const doc = (
    <PdfDocument title={input.title} author={input.sender.name} creator="QueensGuard.tech Cover Letters">
      <Page size={size} style={{ paddingTop: marginPt, paddingBottom: marginPt + 20, paddingLeft: marginPt, paddingRight: marginPt, fontFamily: 'QGSans', color: '#0F172A' }} wrap>
        <View style={{ marginBottom: 18, borderBottomWidth: 1.2, borderBottomColor: '#1D4ED8', borderBottomStyle: 'solid', paddingBottom: 8 }}>
          <Text style={{ fontSize: 20, fontWeight: 700, color: '#0F172A' }}>{input.sender.name || 'Cover letter'}</Text>
          <Text style={{ fontSize: 9.5, color: '#475569', marginTop: 4 }}>{senderLines(input.sender)}</Text>
        </View>
        <Text style={{ fontSize: 10.5, color: '#334155', marginBottom: 12 }}>{input.dateLabel}</Text>
        {input.recipientBlock?.trim() ? (
          <Text style={{ fontSize: 10.5, color: '#334155', marginBottom: 14, lineHeight: 1.45 }}>{input.recipientBlock.trim()}</Text>
        ) : null}
        <Text style={{ fontSize: 10.5, marginBottom: 10 }}>{input.content.salutation}</Text>
        {input.content.paragraphs.map((p, i) => (
          <Text key={i} style={{ fontSize: 10.5, lineHeight: 1.52, marginBottom: 10, color: '#1E293B' }}>{p}</Text>
        ))}
        <View style={{ marginTop: 6 }}>
          <Text style={{ fontSize: 10.5, color: '#1E293B' }}>{input.content.closing}</Text>
          <Text style={{ fontSize: 10.5, fontWeight: 600, color: '#0F172A', marginTop: 8 }}>{input.content.signature}</Text>
        </View>
        <View fixed style={{ position: 'absolute', bottom: marginPt * 0.6, left: marginPt, right: marginPt, alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 8, color: '#64748B' }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </PdfDocument>
  );
  const buf = await renderToBuffer(doc);
  return Buffer.from(buf);
}

export async function buildCoverLetterDocx(input: CoverLetterExportInput): Promise<Buffer> {
  const marginMm = input.marginMm ?? 22;
  const marginTwip = Math.round(marginMm * 56.6929);
  const pageW = input.paper === 'Letter' ? Math.round(215.9 * 56.6929) : Math.round(210 * 56.6929);
  const pageH = input.paper === 'Letter' ? Math.round(279.4 * 56.6929) : Math.round(297 * 56.6929);
  const children: Paragraph[] = [
    new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: input.sender.name, bold: true, size: 34, color: '0F172A', font: 'Inter' })] }),
    new Paragraph({
      spacing: { after: 220 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '1D4ED8', space: 6 } },
      children: [new TextRun({ text: senderLines(input.sender), size: 19, color: '475569', font: 'Inter' })],
    }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: input.dateLabel, size: 21, font: 'Inter' })] }),
  ];
  if (input.recipientBlock?.trim()) {
    children.push(new Paragraph({ spacing: { after: 220, line: 300 }, children: [new TextRun({ text: input.recipientBlock.trim(), size: 21, font: 'Inter' })] }));
  }
  children.push(new Paragraph({ spacing: { after: 180 }, children: [new TextRun({ text: input.content.salutation, size: 21, font: 'Inter' })] }));
  for (const p of input.content.paragraphs) {
    children.push(new Paragraph({ spacing: { after: 180, line: 310 }, children: [new TextRun({ text: p, size: 21, color: '1E293B', font: 'Inter' })] }));
  }
  children.push(
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: input.content.closing, size: 21, font: 'Inter' })] }),
    new Paragraph({ alignment: AlignmentType.LEFT, children: [new TextRun({ text: input.content.signature, size: 21, bold: true, font: 'Inter' })] }),
  );

  const doc = new DocxDocument({
    title: input.title,
    creator: 'QueensGuard.tech Cover Letters',
    sections: [{
      properties: { page: { size: { width: pageW, height: pageH }, margin: { top: marginTwip, bottom: marginTwip, left: marginTwip, right: marginTwip } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], size: 16, color: '64748B' })] })] }) },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

export { coverLetterPlainText };
