import type { BlockItem, ResumeBlocks, SectionBlock } from './blocks';
import type { ResumeDesign } from './schema';

export const MM_TO_PT = 72 / 25.4;
export const MM_TO_PX = 96 / 25.4;

export interface PaperDimensions {
  widthPt: number;
  heightPt: number;
  widthPx: number;
  widthMm: number;
  heightMm: number;
}

export function getPaperDimensions(paper: 'A4' | 'Letter'): PaperDimensions {
  if (paper === 'Letter') {
    return { widthPt: 612, heightPt: 792, widthPx: 612 * (96 / 72), widthMm: 215.9, heightMm: 279.4 };
  }
  return { widthPt: 210 * MM_TO_PT, heightPt: 297 * MM_TO_PT, widthPx: 210 * MM_TO_PX, widthMm: 210, heightMm: 297 };
}

export type PageNode =
  | { kind: 'heading'; key: string; sectionKey: string; title: string; continued: boolean }
  | { kind: 'item'; key: string; sectionKey: string; item: BlockItem };

export interface PagePlan {
  pageNumber: number;
  main: PageNode[];
  sidebar: PageNode[];
}

function sectionNodes(section: SectionBlock): PageNode[] {
  const nodes: PageNode[] = [{ kind: 'heading', key: `${section.key}-heading`, sectionKey: section.key, title: section.title, continued: false }];
  section.items.forEach((item, idx) => {
    if (item.kind === 'entry' && item.bullets.length > 5) {
      for (let offset = 0; offset < item.bullets.length; offset += 5) {
        const chunk = item.bullets.slice(offset, offset + 5);
        nodes.push({
          kind: 'item',
          key: `${section.key}-${item.id}-${idx}-part-${offset}`,
          sectionKey: section.key,
          item: {
            ...item,
            id: `${item.id}-part-${offset}`,
            heading: offset === 0 ? item.heading : `${item.heading || 'Role'} (continued)`,
            subheading: offset === 0 ? item.subheading : undefined,
            dateText: offset === 0 ? item.dateText : undefined,
            metaText: offset === 0 ? item.metaText : undefined,
            bullets: chunk,
          },
        });
      }
      return;
    }
    nodes.push({ kind: 'item', key: `${section.key}-${item.id}-${idx}`, sectionKey: section.key, item });
  });
  return nodes;
}

export function estimateLines(text: string, maxChars: number): number {
  const limit = Math.max(12, Math.floor(maxChars));
  const paragraphs = (text || '').split(/\n+/);
  let total = 0;
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      total += 1;
      continue;
    }
    let lineLength = 0;
    let lines = 1;
    for (const word of words) {
      if (word.length > limit) {
        const extra = Math.ceil(word.length / limit) - 1;
        lines += extra;
        if (lineLength > 0) {
          lines += 1;
          lineLength = 0;
        }
        lineLength = word.length % limit;
        continue;
      }
      const added = lineLength === 0 ? word.length : word.length + 1;
      if (lineLength + added > limit) {
        lines += 1;
        lineLength = word.length;
      } else {
        lineLength += added;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}

export interface Metrics {
  usableHeight: number;
  pageHeight: number;
  marginPt: number;
  fontSize: number;
  lineHeightPt: number;
  density: number;
}

function itemTextLength(item: BlockItem): number {
  if (item.kind === 'text') return item.text.length;
  if (item.kind === 'tags') return item.textForm.length;
  return [item.heading, item.subheading, item.dateText, item.metaText].filter(Boolean).join(' ').length;
}

export function estimateNodeHeight(node: PageNode, widthPt: number, metrics: Metrics, fontFamily: 'sans' | 'serif'): number {
  const factor = fontFamily === 'serif' ? 0.5 : 0.48;
  const charsPerLine = Math.max(22, (widthPt / (metrics.fontSize * factor)) * 0.86);
  const lh = metrics.lineHeightPt;
  if (node.kind === 'heading') {
    return 10 * metrics.density + (metrics.fontSize * 1.12 * 1.3) + 6 * metrics.density;
  }
  const item = node.item;
  if (item.kind === 'text') {
    return estimateLines(item.text, charsPerLine) * lh + 8 * metrics.density;
  }
  if (item.kind === 'tags') {
    return estimateLines(item.textForm, charsPerLine) * lh + 8 * metrics.density;
  }
  const topLine = [item.heading, item.subheading, item.dateText].filter(Boolean).join(' · ');
  let height = estimateLines(topLine, charsPerLine) * lh * 1.08 + 4 * metrics.density;
  if (item.metaText) height += estimateLines(item.metaText, charsPerLine) * (lh * 0.95) + 2;
  for (const b of item.bullets) {
    height += estimateLines(b, Math.max(20, (charsPerLine - 4))) * lh + 3 * metrics.density;
  }
  height += 7 * metrics.density;
  // Avoid unused helper warning while keeping length available for future analytics.
  void itemTextLength(item);
  return height * 1.07;
}

export function paginateSectionList(sections: SectionBlock[], widthPt: number, design: ResumeDesign, metrics: Metrics, fontFamily: 'sans' | 'serif'): PageNode[][] {
  const pages: PageNode[][] = [];
  let current: PageNode[] = [];
  let used = 0;
  const startNewPage = () => {
    if (current.length) pages.push(current);
    current = [];
    used = 0;
  };

  for (const section of sections) {
    if (section.pageBreakBefore && current.length) startNewPage();
    const nodes = sectionNodes(section);
    let cursor = 0;
    while (cursor < nodes.length) {
      const node = nodes[cursor]!;
      const height = estimateNodeHeight(node, widthPt, metrics, fontFamily);
      let needed = height;
      if (node.kind === 'heading') {
        const next = nodes[cursor + 1];
        needed += next ? estimateNodeHeight(next, widthPt, metrics, fontFamily) : 40;
      }
      if (used + needed > metrics.usableHeight && current.length > 0) {
        // Insert a continuation heading on the new page when splitting an existing section's items.
        const isSplittingSameSection = current.some((n) => n.sectionKey === section.key) || node.kind === 'item';
        startNewPage();
        if (isSplittingSameSection && node.kind === 'item') {
          const cont: PageNode = { kind: 'heading', key: `${section.key}-cont-${cursor}`, sectionKey: section.key, title: `${section.title} (continued)`, continued: true };
          current.push(cont);
          used += estimateNodeHeight(cont, widthPt, metrics, fontFamily) * 0.8;
        }
      }
      current.push(node);
      used += height;
      cursor += 1;
    }
  }
  if (current.length) pages.push(current);
  return pages.length ? pages : [[]];
}

export function paginateResume(blocks: ResumeBlocks, paper: 'A4' | 'Letter', design: ResumeDesign): PagePlan[] {
  const dims = getPaperDimensions(paper);
  const marginPt = design.marginMm * MM_TO_PT;
  const metrics: Metrics = {
    usableHeight: dims.heightPt - marginPt * 2 - 26,
    pageHeight: dims.heightPt,
    marginPt,
    fontSize: design.fontSize,
    lineHeightPt: design.fontSize * design.lineHeight,
    density: design.density,
  };
  const usableWidth = dims.widthPt - marginPt * 2;
  const mainWidth = blocks.isTwoColumn ? usableWidth * blocks.mainWidthFraction - 10 : usableWidth;
  const sideWidth = blocks.isTwoColumn ? usableWidth * (1 - blocks.mainWidthFraction) - 12 : usableWidth;

  const mainPages = paginateSectionList(blocks.main, mainWidth, design, metrics, design.fontFamily);
  const sidebarPages = blocks.isTwoColumn ? paginateSectionList(blocks.sidebar, sideWidth, design, metrics, design.fontFamily) : [[]];
  const total = Math.max(mainPages.length, sidebarPages.length, 1);
  return Array.from({ length: total }, (_, i) => ({
    pageNumber: i + 1,
    main: mainPages[i] ?? [],
    sidebar: blocks.isTwoColumn ? sidebarPages[i] ?? [] : [],
  }));
}

export function mixWithWhite(hex: string, amount = 0.9): string {
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length !== 6) return '#F1F5F9';
  const parts = [0, 2, 4].map((i) => parseInt(cleanHex.slice(i, i + 2), 16));
  const mixed = parts.map((c) => Math.round(c + (255 - c) * amount));
  return '#' + mixed.map((c) => c.toString(16).padStart(2, '0')).join('');
}
