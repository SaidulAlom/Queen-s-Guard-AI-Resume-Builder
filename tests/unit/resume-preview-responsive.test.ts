import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ResumePreview, computePreviewScale } from '@/components/resume/resume-preview';
import { getPaperDimensions } from '@/features/resume/pagination';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { createEmptyResumeContent } from '@/features/resume/schema';

describe('ResumePreview responsive scaling', () => {
  const a4 = getPaperDimensions('A4');
  const letter = getPaperDimensions('Letter');

  it('scales Letter and A4 sheets down to fit mobile (360px viewport ~290px container) without clipping', () => {
    const letterScale = computePreviewScale({
      paperWidthPx: letter.widthPx,
      containerWidthPx: 290,
      targetScale: 1,
      fitToWidth: true,
    });
    expect(letterScale * letter.widthPx).toBeLessThanOrEqual(290);
    expect(letterScale).toBeGreaterThan(0.3);

    const a4Scale = computePreviewScale({
      paperWidthPx: a4.widthPx,
      containerWidthPx: 290,
      targetScale: 1,
      fitToWidth: true,
    });
    expect(a4Scale * a4.widthPx).toBeLessThanOrEqual(290);
    expect(a4Scale).toBeGreaterThan(0.3);
  });

  it('scales Letter and A4 sheets cleanly for laptop (460px) and desktop (580px) editor preview panes', () => {
    for (const width of [420, 460, 520, 580, 620]) {
      const scale = computePreviewScale({
        paperWidthPx: letter.widthPx,
        containerWidthPx: width,
        targetScale: 1,
        fitToWidth: true,
      });
      expect(scale * letter.widthPx).toBeLessThanOrEqual(width);
      expect(scale).toBeLessThanOrEqual(1);
    }
  });

  it('caps fit scale at targetScale when container is wider than paper', () => {
    const scale = computePreviewScale({
      paperWidthPx: a4.widthPx,
      containerWidthPx: 1100,
      targetScale: 0.85,
      fitToWidth: true,
    });
    expect(scale).toBe(0.85);
  });

  it('respects explicit manual zoom when fitToWidth is false', () => {
    const scale = computePreviewScale({
      paperWidthPx: letter.widthPx,
      containerWidthPx: 320,
      targetScale: 1.2,
      fitToWidth: false,
    });
    expect(scale).toBe(1.2);
  });

  it('falls back to targetScale before container width is measured (SSR / hidden tab)', () => {
    const scale = computePreviewScale({
      paperWidthPx: letter.widthPx,
      containerWidthPx: 0,
      targetScale: 0.75,
      fitToWidth: true,
    });
    expect(scale).toBe(0.75);
  });

  it('shrinks thumbnail scale when card is narrower than thumbnail width', () => {
    const normalCard = computePreviewScale({
      paperWidthPx: a4.widthPx,
      containerWidthPx: 320,
      targetScale: 0.31,
      fitToWidth: true,
    });
    expect(normalCard).toBe(0.31);

    const narrowCard = computePreviewScale({
      paperWidthPx: a4.widthPx,
      containerWidthPx: 180,
      targetScale: 0.31,
      fitToWidth: true,
    });
    expect(narrowCard * a4.widthPx).toBeLessThanOrEqual(180);
    expect(narrowCard).toBeLessThan(0.31);
  });

  it('renders accessible non-clipping scroll track and explicit scaled width and height for full previews', () => {
    const content = createEmptyResumeContent();
    content.personal.fullName = 'SAIDUL ALOM';
    content.personal.headline = 'IT ASSISTANT';
    const tpl = getTemplateBySlug('ats-classic')!;
    const design = createDefaultDesign('ats-classic');

    const html = renderToStaticMarkup(
      React.createElement(ResumePreview, {
        content,
        design,
        template: tpl,
        paper: 'Letter',
        zoom: 0.5,
        fitToWidth: false,
      }),
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Resume layout preview (scrollable)"');
    expect(html).toContain('w-max min-w-full');
    expect(html).toContain('width:408px;height:528px');
    expect(html).toContain('transform:scale(0.5)');
    expect(html).toContain('SAIDUL ALOM');
  });

  it('renders thumbnail with exact scaled width and height without double-shrinking', () => {
    const content = createEmptyResumeContent();
    content.personal.fullName = 'Aarav Sharma';
    const tpl = getTemplateBySlug('modern-pro') ?? getTemplateBySlug('ats-classic')!;
    const design = createDefaultDesign(tpl.slug);

    const html = renderToStaticMarkup(
      React.createElement(ResumePreview, {
        content,
        design,
        template: tpl,
        paper: 'Letter',
        thumbnail: true,
        zoom: 0.25,
        fitToWidth: false,
      }),
    );

    expect(html).toContain('width:204px;height:264px');
    expect(html).toContain('transform:scale(0.25)');
    expect(html).not.toContain('role="region"');
  });
});
