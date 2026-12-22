'use client';

import React from 'react';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';
import { buildResumeBlocks, type BlockItem } from '@/features/resume/blocks';
import { getPaperDimensions, mixWithWhite, MM_TO_PX, paginateResume, type PageNode } from '@/features/resume/pagination';
import { cn } from '@/lib/utils';

function displayLink(value: string): string {
  return value.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function ItemView({
  item,
  accent,
  muted,
  fontSize,
  lineHeight,
  density,
  fontFamily,
}: {
  item: BlockItem;
  accent: string;
  muted: string;
  fontSize: number;
  lineHeight: number;
  density: number;
  fontFamily: 'sans' | 'serif';
}) {
  const family = fontFamily === 'serif' ? 'Georgia, "Source Serif 4", serif' : 'Inter, system-ui, sans-serif';
  if (item.kind === 'text') {
    return (
      <p style={{ fontFamily: family, fontSize, lineHeight, marginBottom: 7 * density, color: '#1E293B', whiteSpace: 'pre-wrap' }}>
        {item.text}
      </p>
    );
  }
  if (item.kind === 'tags') {
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${3 * density}px ${5 * density}px`, marginBottom: 7 * density, fontFamily: family }}>
        {item.tags.map((tag, i) => (
          <span
            key={`${tag}-${i}`}
            style={{
              fontSize: fontSize * 0.92,
              lineHeight: lineHeight,
              color: '#0F172A',
              backgroundColor: fontFamily === 'serif' ? 'transparent' : mixWithWhite(accent, 0.92),
              border: fontFamily === 'serif' ? 'none' : `0.5px solid ${mixWithWhite(accent, 0.75)}`,
              padding: fontFamily === 'serif' ? 0 : `${1.5 * density}px ${5 * density}px`,
              borderRadius: fontFamily === 'serif' ? 0 : 3,
            }}
          >
            {tag}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div style={{ marginBottom: 7.5 * density, fontFamily: family, breakInside: 'avoid' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: fontSize * 1.02, fontWeight: 600, color: '#0F172A', lineHeight: lineHeight }}>{item.heading}</span>
        {item.dateText ? <span style={{ fontSize: fontSize * 0.9, color: muted, flexShrink: 0 }}>{item.dateText}</span> : null}
      </div>
      {item.subheading ? (
        <div style={{ fontSize: fontSize * 0.95, fontWeight: 500, color: accent, marginTop: 1 }}>{item.subheading}</div>
      ) : null}
      {item.metaText ? (
        <div style={{ fontSize: fontSize * 0.88, color: muted, marginTop: 1 }}>{displayLink(item.metaText)}</div>
      ) : null}
      {item.bullets.length > 0 ? (
        <ul style={{ margin: `${3 * density}px 0 0`, paddingLeft: 14, listStyleType: 'disc', color: '#1E293B' }}>
          {item.bullets.map((b, idx) => (
            <li key={idx} style={{ fontSize, lineHeight, marginBottom: 2 * density, paddingLeft: 1 }}>{b}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function NodesView({
  nodes,
  accent,
  fontSize,
  lineHeight,
  density,
  fontFamily,
  isSidebar,
}: {
  nodes: PageNode[];
  accent: string;
  fontSize: number;
  lineHeight: number;
  density: number;
  fontFamily: 'sans' | 'serif';
  isSidebar?: boolean;
}) {
  const family = fontFamily === 'serif' ? 'Georgia, "Source Serif 4", serif' : 'Inter, system-ui, sans-serif';
  const muted = '#475569';
  const bySection: Array<{ key: string; title: string; nodes: PageNode[]; continued: boolean }> = [];
  for (const node of nodes) {
    if (node.kind === 'heading') {
      bySection.push({ key: node.key, title: node.title, nodes: [], continued: node.continued });
    } else {
      const last = bySection[bySection.length - 1];
      if (last) last.nodes.push(node);
    }
  }
  return (
    <>
      {bySection.map((sec) => (
        <section key={sec.key} style={{ marginBottom: (isSidebar ? 11 : 11) * density, fontFamily: family }}>
          <h2
            style={{
              fontSize: isSidebar ? fontSize * 0.98 : fontSize * 1.08,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: accent,
              margin: `0 0 ${6 * density}px 0`,
              paddingBottom: isSidebar ? 0 : 3,
              borderBottom: isSidebar ? 'none' : `1px solid ${mixWithWhite(accent, 0.62)}`,
              fontFamily: family,
            }}
          >
            {sec.title}
          </h2>
          {sec.nodes.map((n) =>
            n.kind === 'item' ? (
              <ItemView key={n.key} item={n.item} accent={accent} muted={muted} fontSize={fontSize} lineHeight={lineHeight} density={density} fontFamily={fontFamily} />
            ) : null,
          )}
        </section>
      ))}
    </>
  );
}

export interface ResumePreviewProps {
  content: ResumeContent;
  design: ResumeDesign;
  template: TemplateDefinition;
  paper?: 'A4' | 'Letter';
  zoom?: number;
  className?: string;
  thumbnail?: boolean;
  showWatermark?: boolean;
}

export function ResumePreview({
  content,
  design,
  template,
  paper = 'A4',
  zoom = 1,
  className,
  thumbnail = false,
  showWatermark = false,
}: ResumePreviewProps) {
  const dims = getPaperDimensions(paper);
  const blocks = buildResumeBlocks(content, template, design, { showEmpty: false });
  const pages = paginateResume(blocks, paper, design);
  const marginPx = design.marginMm * MM_TO_PX;
  const family = design.fontFamily === 'serif' ? 'Georgia, "Source Serif 4", serif' : 'Inter, system-ui, sans-serif';
  const sideBg = mixWithWhite(design.accentColor, template.slug === 'academic' ? 0.96 : 0.92);
  const leftRail = blocks.sideOnLeft;

  const renderHeader = (isFirst: boolean) => {
    if (!isFirst) return null;
    const name = blocks.header.name || '';
    const headline = blocks.header.headline;
    return (
      <header style={{ marginBottom: 12 * design.density, borderBottom: `2px solid ${design.accentColor}`, paddingBottom: 8 * design.density, fontFamily: family }}>
        <div style={{ fontSize: Math.max(20, design.fontSize * 2.15), fontWeight: 700, color: '#0F172A', letterSpacing: '-0.015em', lineHeight: 1.15 }}>
          {name || <span style={{ color: '#64748B' }}>Your Name</span>}
        </div>
        {headline ? (
          <div style={{ fontSize: design.fontSize * 1.12, color: design.accentColor, fontWeight: 600, marginTop: 4 }}>{headline}</div>
        ) : null}
        {blocks.header.contactLine ? (
          <div style={{ fontSize: design.fontSize * 0.88, color: '#334155', marginTop: 5, lineHeight: 1.45 }}>
            <div>
              {[content.personal.email, content.personal.phone, content.personal.location].map((x) => x.trim()).filter(Boolean).join('  |  ')}
            </div>
            {[content.personal.website, content.personal.linkedin, content.personal.github].some((x) => x.trim()) ? (
              <div style={{ marginTop: 2 }}>
                {[content.personal.website, content.personal.linkedin, content.personal.github].map((x) => x.trim()).filter(Boolean).map(displayLink).join('  |  ')}
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
    );
  };

  const sheets = pages.map((page) => {
    const mainNodes = page.main;
    const sideNodes = page.sidebar;
    return (
      <div
        key={page.pageNumber}
        className="resume-sheet relative bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
        style={{
          width: dims.widthPx,
          minHeight: dims.heightPt * (96 / 72),
          padding: `${marginPx}px ${marginPx}px ${marginPx + 18}px ${marginPx}px`,
          boxSizing: 'border-box',
          position: 'relative',
        }}
        data-resume-page={page.pageNumber}
      >
        {renderHeader(page.pageNumber === 1)}
        {blocks.isTwoColumn ? (
          <div style={{ display: 'flex', gap: 18, alignItems: 'stretch', flexDirection: leftRail ? 'row' : 'row-reverse' }}>
            <aside
              style={{
                width: `${(1 - blocks.mainWidthFraction) * 100}%`,
                backgroundColor: sideBg,
                borderRadius: 2,
                padding: `${10 * design.density}px`,
                flexShrink: 0,
              }}
            >
              {sideNodes.length ? (
                <NodesView nodes={sideNodes} accent={design.accentColor} fontSize={design.fontSize * 0.92} lineHeight={design.lineHeight} density={design.density} fontFamily={design.fontFamily} isSidebar />
              ) : !thumbnail ? null : null}
            </aside>
            <main style={{ flex: 1, minWidth: 0 }}>
              {mainNodes.length ? (
                <NodesView nodes={mainNodes} accent={design.accentColor} fontSize={design.fontSize} lineHeight={design.lineHeight} density={design.density} fontFamily={design.fontFamily} />
              ) : page.pageNumber === 1 ? (
                <p style={{ fontSize: design.fontSize, color: '#64748B', fontFamily: family }}>Add your experience, projects, or education to see your resume take shape.</p>
              ) : null}
            </main>
          </div>
        ) : (
          <main style={{ fontFamily: family }}>
            <NodesView nodes={page.main} accent={design.accentColor} fontSize={design.fontSize} lineHeight={design.lineHeight} density={design.density} fontFamily={design.fontFamily} />
          </main>
        )}
        {showWatermark ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <span style={{ transform: 'rotate(-28deg)', fontSize: 52, fontWeight: 700, color: 'rgba(29,78,216,0.07)' }}>QueensGuard Preview</span>
          </div>
        ) : null}
        <div style={{ position: 'absolute', bottom: marginPx * 0.55, left: marginPx, right: marginPx, display: 'flex', justifyContent: 'space-between', fontSize: 8.5, color: '#64748B' }}>
          <span>{blocks.header.name || 'Resume'}</span>
          <span>Page {page.pageNumber} of {pages.length}</span>
        </div>
      </div>
    );
  });

  if (thumbnail) {
    const scale = 0.32 * zoom;
    return (
      <div className={cn('overflow-hidden rounded-md bg-slate-100', className)} style={{ height: dims.heightPt * (96 / 72) * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: dims.widthPx }}>
          {sheets[0]}
        </div>
      </div>
    );
  }

  return (
    <div role="region" aria-label="Resume layout preview (scrollable)" tabIndex={0} className={cn('flex flex-col items-center gap-6 overflow-x-auto py-4', className)}>
      {sheets.map((sheet, i) => (
        <div key={i} style={{ width: dims.widthPx * zoom, flexShrink: 0 }}>
          <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: dims.widthPx }}>{sheet}</div>
        </div>
      ))}
    </div>
  );
}
