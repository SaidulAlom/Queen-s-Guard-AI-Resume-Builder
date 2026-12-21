import React from 'react';
import { Document, Page, Text, View, renderToBuffer } from '@react-pdf/renderer';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';
import { buildResumeBlocks } from '@/features/resume/blocks';
import { MM_TO_PT, mixWithWhite, paginateResume, type PageNode } from '@/features/resume/pagination';
import { ensurePdfFontsRegistered } from './fonts';
import type { BlockItem } from '@/features/resume/blocks';

function pdfSafe(text: string): string {
  // Normalise characters that subset poorly in legacy viewers while keeping text selectable.
  return text.replaceAll('\u00a0', ' ');
}

function displayLink(value: string): string {
  return value.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function PdfNodes({
  nodes,
  accent,
  fontSize,
  lineHeight,
  density,
  isSidebar,
}: {
  nodes: PageNode[];
  accent: string;
  fontSize: number;
  lineHeight: number;
  density: number;
  isSidebar?: boolean;
}) {
  const muted = '#475569';
  const body = '#1E293B';
  const ink = '#0F172A';
  const groups: Array<{ key: string; title: string; items: Array<{ key: string; item: BlockItem }> }> = [];
  for (const node of nodes) {
    if (node.kind === 'heading') groups.push({ key: node.key, title: node.title, items: [] });
    else groups[groups.length - 1]?.items.push({ key: node.key, item: node.item });
  }

  return (
    <>
      {groups.map((g) => (
        <View key={g.key} style={{ marginBottom: (isSidebar ? 10 : 11) * density }}>
          <View
            style={{
              marginBottom: 6 * density,
              paddingBottom: isSidebar ? 0 : 3,
              borderBottomWidth: isSidebar ? 0 : 0.8,
              borderBottomColor: mixWithWhite(accent, 0.6),
              borderBottomStyle: 'solid',
            }}
          >
            <Text
              style={{
                fontSize: isSidebar ? fontSize * 0.95 : fontSize * 1.08,
                fontWeight: 700,
                color: accent,
                letterSpacing: 0.7,
                textTransform: 'uppercase',
              }}
            >
              {pdfSafe(g.title)}
            </Text>
          </View>
          {g.items.map(({ key, item }) => {
            if (item.kind === 'text') {
              return (
                <Text key={key} style={{ fontSize, lineHeight, color: body, marginBottom: 6 * density }}>
                  {pdfSafe(item.text)}
                </Text>
              );
            }
            if (item.kind === 'tags') {
              return (
                <View key={key} style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 * density }}>
                  {item.tags.map((tag, i) => (
                    <Text
                      key={`${key}-${i}`}
                      style={{
                        fontSize: fontSize * 0.92,
                        lineHeight,
                        color: ink,
                        marginRight: 5,
                        marginBottom: 3,
                        backgroundColor: mixWithWhite(accent, 0.92),
                        paddingHorizontal: 4,
                        paddingVertical: 1.5,
                      }}
                    >
                      {pdfSafe(tag)}
                    </Text>
                  ))}
                </View>
              );
            }
            return (
              <View key={key} wrap={false} style={{ marginBottom: 7 * density }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <Text style={{ fontSize: fontSize * 1.02, fontWeight: 600, color: ink, flex: 1 }}>{pdfSafe(item.heading)}</Text>
                  {item.dateText ? <Text style={{ fontSize: fontSize * 0.9, color: muted }}>{pdfSafe(item.dateText)}</Text> : null}
                </View>
                {item.subheading ? (
                  <Text style={{ fontSize: fontSize * 0.95, fontWeight: 500, color: accent, marginTop: 1 }}>{pdfSafe(item.subheading)}</Text>
                ) : null}
                {item.metaText ? (
                  <Text style={{ fontSize: fontSize * 0.88, color: muted, marginTop: 1 }}>{pdfSafe(displayLink(item.metaText))}</Text>
                ) : null}
                {item.bullets.map((b, bi) => (
                  <View key={bi} style={{ flexDirection: 'row', marginTop: 2.5 * density, paddingLeft: 4 }}>
                    <Text style={{ fontSize, lineHeight, color: accent, width: 10 }}>{'•'}</Text>
                    <Text style={{ fontSize, lineHeight, color: body, flex: 1 }}>{pdfSafe(b)}</Text>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      ))}
    </>
  );
}

export interface BuildResumePdfInput {
  title: string;
  content: ResumeContent;
  design: ResumeDesign;
  template: TemplateDefinition;
  paper: 'A4' | 'Letter';
}

export async function buildResumePdf(input: BuildResumePdfInput): Promise<Buffer> {
  ensurePdfFontsRegistered();
  const { content, design, template, paper, title } = input;
  const blocks = buildResumeBlocks(content, template, design);
  const plans = paginateResume(blocks, paper, design);
  const marginPt = design.marginMm * MM_TO_PT;
  const pageSize: 'A4' | 'LETTER' = paper === 'Letter' ? 'LETTER' : 'A4';
  const sideBg = mixWithWhite(design.accentColor, 0.92);
  const leftRail = blocks.sideOnLeft;
  const sidePct = `${Math.round((1 - blocks.mainWidthFraction) * 100)}%` as `${number}%`;
  const mainPct = `${100 - Math.round((1 - blocks.mainWidthFraction) * 100)}%` as `${number}%`;
  const hasSidebarContent = blocks.sidebar.length > 0;
  const contactText = [
    content.personal.email,
    content.personal.phone,
    content.personal.location,
  ].map((s) => s.trim()).filter(Boolean).join('  |  ');
  const linkText = [content.personal.website, content.personal.linkedin, content.personal.github]
    .map((s) => s.trim()).filter(Boolean).map(displayLink).join('  |  ');

  const element = (
    <Document title={title || content.personal.fullName || 'Resume'} author={content.personal.fullName || 'QueensGuard user'} creator="QueensGuard.tech Resume AI" producer="QueensGuard.tech">
      {plans.map((plan) => {
        const showHeader = plan.pageNumber === 1;
        return (
          <Page
            key={`p-${plan.pageNumber}`}
            size={pageSize}
            wrap={false}
            style={{
              backgroundColor: '#FFFFFF',
              paddingTop: marginPt,
              paddingLeft: marginPt,
              paddingRight: marginPt,
              paddingBottom: marginPt + 24,
              fontFamily: design.fontFamily === 'serif' ? 'QGSerif' : 'QGSans',
              color: '#0F172A',
            }}
          >
            {showHeader ? (
              <View style={{ marginBottom: 12 * design.density, borderBottomWidth: 1.6, borderBottomColor: design.accentColor, borderBottomStyle: 'solid', paddingBottom: 8 * design.density }}>
                <Text style={{ fontSize: Math.max(19, design.fontSize * 2.05), fontWeight: 700, color: '#0F172A' }}>
                  {pdfSafe(blocks.header.name)}
                </Text>
                {blocks.header.headline ? (
                  <Text style={{ fontSize: design.fontSize * 1.1, fontWeight: 600, color: design.accentColor, marginTop: 3 }}>
                    {pdfSafe(blocks.header.headline)}
                  </Text>
                ) : null}
                {contactText ? <Text style={{ fontSize: design.fontSize * 0.86, color: '#475569', marginTop: 5, lineHeight: 1.4 }}>{pdfSafe(contactText)}</Text> : null}
                {linkText ? <Text style={{ fontSize: design.fontSize * 0.86, color: '#475569', marginTop: 2, lineHeight: 1.4 }}>{pdfSafe(linkText)}</Text> : null}
              </View>
            ) : (
              <Text fixed={false} style={{ fontSize: design.fontSize * 0.85, color: '#64748B', marginBottom: 8, textAlign: 'right' }}>
                {pdfSafe(blocks.header.name)}{content.personal.headline ? `  ·  ${pdfSafe(content.personal.headline)}` : ''}
              </Text>
            )}
            {blocks.isTwoColumn && hasSidebarContent ? (
              <View style={{ flexDirection: leftRail ? 'row' : 'row-reverse', gap: 16 }}>
                <View style={{ width: sidePct, backgroundColor: sideBg, padding: 10 * design.density, borderRadius: 2 }}>
                  <PdfNodes nodes={plan.sidebar} accent={design.accentColor} fontSize={design.fontSize * 0.9} lineHeight={design.lineHeight} density={design.density} />
                </View>
                <View style={{ width: mainPct }}>
                  <PdfNodes nodes={plan.main} accent={design.accentColor} fontSize={design.fontSize} lineHeight={design.lineHeight} density={design.density} />
                </View>
              </View>
            ) : (
              <View>
                <PdfNodes nodes={plan.main} accent={design.accentColor} fontSize={design.fontSize} lineHeight={design.lineHeight} density={design.density} />
              </View>
            )}
            <View fixed style={{ position: 'absolute', bottom: marginPt * 0.65, left: marginPt, right: marginPt, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 8, color: '#64748B' }}>{pdfSafe(blocks.header.name)}</Text>
              <Text style={{ fontSize: 8, color: '#64748B' }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
            </View>
          </Page>
        );
      })}
    </Document>
  );

  const buf = await renderToBuffer(element);
  return Buffer.from(buf);
}
