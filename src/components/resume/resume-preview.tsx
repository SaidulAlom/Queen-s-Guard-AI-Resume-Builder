'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import type { TemplateDefinition } from '@/features/templates/types';
import { buildResumeBlocks, type BlockItem } from '@/features/resume/blocks';
import { getPaperDimensions, mixWithWhite, MM_TO_PX, paginateResume, type PageNode } from '@/features/resume/pagination';
import { cn } from '@/lib/utils';

export function computePreviewScale({
  paperWidthPx,
  containerWidthPx,
  targetScale,
  fitToWidth,
  safetyMarginPx = 4,
  minScale = 0.15,
}: {
  paperWidthPx: number;
  containerWidthPx: number;
  targetScale: number;
  fitToWidth: boolean;
  safetyMarginPx?: number;
  minScale?: number;
}): number {
  if (!fitToWidth || containerWidthPx <= 0 || paperWidthPx <= 0) {
    return targetScale;
  }
  const available = Math.max(120, containerWidthPx - safetyMarginPx);
  return Math.min(targetScale, Math.max(minScale, available / paperWidthPx));
}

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
      <p style={{ fontFamily: family, fontSize, lineHeight, marginBottom: 7 * density, color: '#1E293B', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}>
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
              overflowWrap: 'break-word',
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
        <span style={{ fontSize: fontSize * 1.02, fontWeight: 600, color: '#0F172A', lineHeight: lineHeight, minWidth: 0, overflowWrap: 'break-word' }}>{item.heading}</span>
        {item.dateText ? <span style={{ fontSize: fontSize * 0.9, color: muted, flexShrink: 0 }}>{item.dateText}</span> : null}
      </div>
      {item.subheading ? (
        <div style={{ fontSize: fontSize * 0.95, fontWeight: 500, color: accent, marginTop: 1, overflowWrap: 'break-word' }}>{item.subheading}</div>
      ) : null}
      {item.metaText ? (
        <div style={{ fontSize: fontSize * 0.88, color: muted, marginTop: 1, overflowWrap: 'anywhere' }}>{displayLink(item.metaText)}</div>
      ) : null}
      {item.bullets.length > 0 ? (
        <ul style={{ margin: `${3 * density}px 0 0`, paddingLeft: 14, listStyleType: 'disc', color: '#1E293B' }}>
          {item.bullets.map((bullet, idx) => (
            <li key={idx} style={{ fontSize, lineHeight, marginBottom: 2 * density, paddingLeft: 1, overflowWrap: 'break-word' }}>{bullet}</li>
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
        <section key={sec.key} style={{ marginBottom: 11 * density, fontFamily: family }}>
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
              overflowWrap: 'break-word',
            }}
          >
            {sec.title}
          </h2>
          {sec.nodes.map((node) =>
            node.kind === 'item' ? (
              <ItemView key={node.key} item={node.item} accent={accent} muted={muted} fontSize={fontSize} lineHeight={lineHeight} density={density} fontFamily={fontFamily} />
            ) : null,
          )}
        </section>
      ))}
    </>
  );
}

function ScaledSheet({
  widthPx,
  minHeightPx,
  scale,
  children,
}: {
  widthPx: number;
  minHeightPx: number;
  scale: number;
  children: React.ReactNode;
}) {
  const sheetHostRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = sheetHostRef.current;
    if (!el) return;

    const measure = () => {
      const next = el.offsetHeight;
      setMeasuredHeight((prev) => {
        const target = next > 0 ? next : null;
        if (prev === target) return prev;
        if (prev !== null && target !== null && Math.abs(prev - target) <= 0.5) return prev;
        return target;
      });
    };

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }

    const rafId = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(rafId);
  }, [minHeightPx]);

  const unscaledHeight = Math.max(minHeightPx, measuredHeight ?? minHeightPx);
  const scaledWidth = widthPx * scale;
  const scaledHeight = unscaledHeight * scale;

  return (
    <div
      className="relative shrink-0 shadow-sm"
      style={{
        width: scaledWidth,
        height: scaledHeight,
      }}
    >
      <div
        ref={sheetHostRef}
        style={{
          width: widthPx,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export interface ResumePreviewProps {
  content: ResumeContent;
  design: ResumeDesign;
  template: TemplateDefinition;
  paper?: 'A4' | 'Letter';
  zoom?: number;
  fitToWidth?: boolean;
  onScaleChange?: (scale: number) => void;
  className?: string;
  thumbnail?: boolean;
  showWatermark?: boolean;
}

export function ResumePreview({
  content,
  design,
  template,
  paper = 'A4',
  zoom,
  fitToWidth = true,
  onScaleChange,
  className,
  thumbnail = false,
  showWatermark = false,
}: ResumePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const dims = getPaperDimensions(paper);
  const pageHeightPx = dims.heightPt * (96 / 72);
  const blocks = buildResumeBlocks(content, template, design, { showEmpty: false });
  const pages = paginateResume(blocks, paper, design);
  const marginPx = design.marginMm * MM_TO_PX;
  const family = design.fontFamily === 'serif' ? 'Georgia, "Source Serif 4", serif' : 'Inter, system-ui, sans-serif';
  const sideBg = mixWithWhite(design.accentColor, template.slug === 'academic' ? 0.96 : 0.92);
  const leftRail = blocks.sideOnLeft;

  const targetScale = zoom ?? (thumbnail ? 0.32 : 1);

  useEffect(() => {
    if (!fitToWidth) return;
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const containerStyle = window.getComputedStyle(el);
      const containerPadX = parseFloat(containerStyle.paddingLeft || '0') + parseFloat(containerStyle.paddingRight || '0');
      const trackEl = trackRef.current;
      const trackStyle = trackEl ? window.getComputedStyle(trackEl) : null;
      const trackPadX = trackStyle
        ? parseFloat(trackStyle.paddingLeft || '0') + parseFloat(trackStyle.paddingRight || '0')
        : 0;
      const nextWidth = Math.max(0, el.clientWidth - containerPadX - trackPadX);
      if (nextWidth > 0) {
        setContainerWidth((prev) => (Math.abs(prev - nextWidth) > 0.5 ? nextWidth : prev));
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }

    const rafId = window.requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', update);
    };
  }, [fitToWidth]);

  const effectiveScale = computePreviewScale({
    paperWidthPx: dims.widthPx,
    containerWidthPx: containerWidth,
    targetScale,
    fitToWidth,
  });

  useEffect(() => {
    onScaleChange?.(effectiveScale);
  }, [effectiveScale, onScaleChange]);

  const renderHeader = (isFirst: boolean) => {
    if (!isFirst) return null;
    const name = blocks.header.name || '';
    const headline = blocks.header.headline;
    return (
      <header style={{ marginBottom: 12 * design.density, borderBottom: `2px solid ${design.accentColor}`, paddingBottom: 8 * design.density, fontFamily: family }}>
        <div style={{ fontSize: Math.max(20, design.fontSize * 2.15), fontWeight: 700, color: '#0F172A', letterSpacing: '-0.015em', lineHeight: 1.15, overflowWrap: 'break-word' }}>
          {name || <span style={{ color: '#64748B' }}>Your Name</span>}
        </div>
        {headline ? (
          <div style={{ fontSize: design.fontSize * 1.12, color: design.accentColor, fontWeight: 600, marginTop: 4, overflowWrap: 'break-word' }}>{headline}</div>
        ) : null}
        {blocks.header.contactLine ? (
          <div style={{ fontSize: design.fontSize * 0.88, color: '#334155', marginTop: 5, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
            <div>
              {[content.personal.email, content.personal.phone, content.personal.location].map((item) => item.trim()).filter(Boolean).join('  |  ')}
            </div>
            {[content.personal.website, content.personal.linkedin, content.personal.github].some((item) => item.trim()) ? (
              <div style={{ marginTop: 2 }}>
                {[content.personal.website, content.personal.linkedin, content.personal.github].map((item) => item.trim()).filter(Boolean).map(displayLink).join('  |  ')}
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
          minHeight: pageHeightPx,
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
                boxSizing: 'border-box',
                overflowWrap: 'break-word',
                flexShrink: 0,
              }}
            >
              {sideNodes.length ? (
                <NodesView nodes={sideNodes} accent={design.accentColor} fontSize={design.fontSize * 0.92} lineHeight={design.lineHeight} density={design.density} fontFamily={design.fontFamily} isSidebar />
              ) : null}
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
        <div style={{ position: 'absolute', bottom: marginPx * 0.55, left: marginPx, right: marginPx, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 8.5, color: '#64748B' }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{blocks.header.name || 'Resume'}</span>
          <span style={{ flexShrink: 0 }}>Page {page.pageNumber} of {pages.length}</span>
        </div>
      </div>
    );
  });

  if (thumbnail) {
    const thumbWidth = dims.widthPx * effectiveScale;
    const thumbHeight = pageHeightPx * effectiveScale;
    return (
      <div ref={containerRef} className={cn('flex w-full min-w-0 justify-center overflow-hidden', className)}>
        <div
          className="shrink-0 overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-slate-200"
          style={{ width: thumbWidth, height: thumbHeight }}
        >
          <div style={{ transform: `scale(${effectiveScale})`, transformOrigin: 'top left', width: dims.widthPx }}>
            {sheets[0]}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Resume layout preview (scrollable)"
      tabIndex={0}
      className={cn('w-full min-w-0 overflow-x-auto', className)}
    >
      <div ref={trackRef} className="mx-auto flex w-max min-w-full flex-col items-center gap-4 px-2 py-3 sm:gap-6 sm:px-3 sm:py-4">
        {sheets.map((sheet, idx) => (
          <ScaledSheet
            key={pages[idx]?.pageNumber ?? idx}
            widthPx={dims.widthPx}
            minHeightPx={pageHeightPx}
            scale={effectiveScale}
          >
            {sheet}
          </ScaledSheet>
        ))}
      </div>
    </div>
  );
}
