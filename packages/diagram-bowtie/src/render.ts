import type { RenderContext } from '@mermaid-js/core';
import type { Paint, SvgWriter } from '@mermaid-js/core/svg';
import { labelSource, layoutLabel, type FontKey } from '@mermaid-js/core/text';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { BOWTIE_METRICS, KIND_LABELS } from './layout.ts';
import type { BowtieBox, BowtieLayout, BowtieLink } from './layout.ts';
import type { BowtieModel } from './model.ts';

export type BowtieRenderContext = Pick<
  RenderContext,
  'theme' | 'idPrefix' | 'rootId' | 'version' | 'config' | 'inline' | 'measurer'
>;

interface Colors {
  readonly fill: Paint;
  readonly line: Paint;
  readonly text: Paint;
}

/** Read the same label semantics without wrapping words or repeating layout's warnings. */
function readableLabel(
  text: string,
  markdown: boolean | undefined,
  ctx: BowtieRenderContext,
  font: FontKey,
  role?: 'node'
): string {
  const source = labelSource(text, { markdown: markdown ?? false }, ctx.config);
  const label = layoutLabel(source.text, font, Infinity, ctx.measurer, {
    ...source,
    ...(ctx.inline && { inline: ctx.inline }),
    ...(role && { role }),
  });
  return label.lines.map((line) => line.map((run) => run.text).join('')).join(' ');
}

function drawBox(
  w: SvgWriter,
  box: BowtieBox,
  layout: BowtieLayout,
  colors: Colors,
  description: string
): void {
  const m = BOWTIE_METRICS;
  const { node, x, y, width, height } = box;
  w.open('g', {
    class: `bowtie-node bowtie-${node.kind}`,
    'data-id': node.id,
    'data-ast': node.ast,
  });
  w.open('title');
  w.text(description);
  w.close();
  w.outline('node', 'rect', {
    x,
    y,
    width,
    height,
    rx: 6,
    fill: colors.fill,
    stroke: colors.line,
    'stroke-width': node.kind === 'topEvent' ? 3 : 1.5,
  });
  w.label(box.heading, x + width / 2, y + m.inset + box.heading.height / 2, {
    fill: colors.text,
    'font-size': layout.headingFont.size,
    'font-weight': 'bold',
  });
  w.label(box.label, x + width / 2, y + 2 * m.inset + box.heading.height + box.label.height / 2, {
    fill: colors.text,
    'font-size': layout.font.size,
  });
  w.close();
}

/** Node identities and full labels provide a reading alternative when no description was authored. */
function defaultDescription(model: BowtieModel, labels: ReadonlyMap<string, string>): string {
  const context = model.nodes.find((node) => node.kind === 'hazard');
  const lines = [`Hazard context: ${context ? labels.get(context.id) : ''}.`];
  for (const path of model.paths) {
    const name = path.kind === 'threatPath' ? 'Threat path' : 'Consequence path';
    lines.push(`${name}: ${path.nodes.map((id) => labels.get(id) ?? id).join('; then ')}.`);
  }
  lines.push(
    'Paths show supplied possible progression. The diagram does not establish causation or control effectiveness.'
  );
  return lines.join(' ');
}

function drawLink(w: SvgWriter, link: BowtieLink, stroke: Paint): void {
  const x1 = link.from.x + link.from.width;
  const y1 = link.from.y + link.from.height / 2;
  const x2 = link.to.x;
  const y2 = link.to.y + link.to.height / 2;
  w.open('g', { class: 'bowtie-path', 'data-ast': link.ast });
  w.outline('edge', 'path', {
    d: w.path().moveTo(x1, y1).lineTo(link.bend, y1).lineTo(link.bend, y2).lineTo(x2, y2).done(),
    fill: 'none',
    stroke,
    'stroke-width': 1.5,
  });
  w.leaf('path', {
    d: w
      .path()
      .moveTo(x2, y2)
      .lineTo(x2 - 7, y2 - 4)
      .lineTo(x2 - 7, y2 + 4)
      .close()
      .done(),
    fill: stroke,
  });
  w.close();
}

/** A whole SVG through the writer; no browser globals, SVG strings or theme-name branches. */
export function renderBowtie(
  model: BowtieModel,
  layout: BowtieLayout,
  ctx: BowtieRenderContext,
  w: SvgWriter
): void {
  const colors: Colors = {
    fill: ctx.theme.color('primaryColor'),
    line: ctx.theme.color('lineColor'),
    text: ctx.theme.color('textColor'),
  };
  const family = ctx.theme.font();
  const labels = new Map(
    model.nodes.map((node) => [
      node.id,
      `${KIND_LABELS[node.kind]} (${node.id}): ${readableLabel(node.label, node.markdown, ctx, layout.font, 'node')}`,
    ])
  );
  const title =
    model.title === undefined
      ? ''
      : readableLabel(model.title, model.titleMarkdown, ctx, layout.font);
  openSvgRoot(w, ctx, {
    name: 'bowtie',
    viewBox: { width: layout.width, height: layout.height },
    maxWidth: false,
    title: model.accTitle.trim() || title || 'Bowtie barrier analysis',
    desc: model.accDescr.trim() || defaultDescription(model, labels),
    attrs: { 'font-family': family, 'font-size': layout.font.size },
  });
  if (layout.title)
    w.label(layout.title, layout.width / 2, BOWTIE_METRICS.padding + layout.title.height / 2, {
      fill: colors.text,
    });
  if (layout.hazard && layout.top) {
    const x = layout.hazard.x + layout.hazard.width / 2;
    w.outline('edge', 'line', {
      class: 'bowtie-context',
      x1: x,
      y1: layout.hazard.y + layout.hazard.height,
      x2: x,
      y2: layout.top.y,
      stroke: colors.line,
      'stroke-width': 1,
    });
  }
  for (const link of layout.links) drawLink(w, link, colors.line);
  for (const box of layout.boxes) drawBox(w, box, layout, colors, labels.get(box.node.id)!);
  w.close();
}
