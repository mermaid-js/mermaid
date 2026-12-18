/**
 * The text backend's share of `core/ascii` (DESIGN §6.3): the `ascii` section resolver, the cell
 * measurer the layout runs with and the cell width that sizes `TextRenderResult.columns`. `api.ts` imports this module
 * lazily, only for `format: 'ascii'`, so an SVG render never loads the kit (R-ASCII-9, D87).
 */
import {
  drawText,
  NotLoadedError,
  type EmbeddedText,
  type TextRenderContext,
} from '@mermaid-js/core';
import {
  asciiOptions,
  cellMeasurer,
  cellWidth,
  withAuthoredDiagramOptions,
} from '@mermaid-js/core/ascii';
import { cellLayout } from '@mermaid-js/core/internal/cell-layout';
import { cellProfile, layered, type CellPadding, type UnitProfile } from '@mermaid-js/core/layout';
import { CellStyles } from './ascii/cell-styles.ts';
import type { Analysis, Parsed } from './analysis-cache.ts';
import type { RenderOptions, TextRenderOptions, TextRenderResult } from './api-types.ts';
import type { BlockText, DrawBlocks } from './block-pass.ts';
import { isPlain, type Snapshot } from './config-snapshot.ts';
import type { contextFor } from './draw-context.ts';
import { builtIn, layoutName, type AnyPlugin, type Registry } from './registry.ts';
import type { Session } from './session.ts';

/** Distinguish a diagram default from the same scalar set by a permitted config layer. */
function authoredDiagramOption({ plugin, prepared: { config }, sources, secure }: Analysis) {
  const section = plugin.configSection ?? plugin.id;
  const resolved = (config as Readonly<Record<string, unknown>>)[section];
  const layers = secure.has(section) ? sources.slice(0, 1) : sources;
  return (key: string): boolean =>
    isPlain(resolved) &&
    Object.hasOwn(resolved, key) &&
    layers.some((layer) => {
      const own = layer?.[section];
      return isPlain(own) && Object.hasOwn(own, key) && own[key] === resolved[key];
    });
}

function unitsFor(registry: Registry, plugin: AnyPlugin, padding: CellPadding): UnitProfile {
  const layout = registry.cellLayouts.get(plugin);
  if (plugin[cellLayout] && !layout)
    throw new NotLoadedError([{ kind: 'diagram', name: `${plugin.id}/ascii` }]);
  const profile = cellProfile(padding);
  // A render-local profile carries the diagram's code across shallow context copies.
  return layout ? Object.defineProperty({ ...profile }, cellLayout, { value: layout }) : profile;
}

/** Warn only when cell placement replaces the requested graph layout (D179, D931). */
function warnLayout(plugin: AnyPlugin, ctx: TextRenderContext): void {
  if (plugin.layoutKind !== 'graph') return;
  const asked = layoutName(ctx.config, plugin);
  const engine = (plugin[cellLayout] && plugin.layoutEngine?.default) ?? 'layered';
  if (engine === asked || (engine === 'layered' && builtIn(asked))) return;
  ctx.warn({
    code: 'ASCII_DROPPED',
    feature: 'layout',
    message: `Text output lays out with the built-in ${engine} engine; layout "${asked}" is not used.`,
  });
}

/**
 * Text output (DESIGN §6.3): cell layout, the ascii hook, columns and rows (D80, D84).
 * Lives in this lazily loaded module so SVG-only renders never carry `drawText` or `cellProfile`
 * (R-ASCII-9, R-PERF-8).
 */
export function drawAscii(
  k: Session,
  text: string,
  s: Snapshot,
  options: RenderOptions | undefined,
  { analysis, full }: Parsed,
  [makeContext, blocksFor]: readonly [
    typeof contextFor,
    ((options: TextRenderOptions) => DrawBlocks<EmbeddedText> | undefined)?,
  ]
): TextRenderResult {
  const { prepared, plugin } = analysis;
  const hook = k.registry.ascii(plugin.id)!;
  // Text output reads the AST and the model's AST ids (D82's drop warnings).
  const parse = full ?? analysis.full();
  const { ascii: explicit, styled } = (options ?? {}) as Partial<TextRenderOptions>;
  const styles = styled === true ? new CellStyles() : undefined;
  const { charset, padding, maxWidth } = asciiOptions(prepared.config, explicit);
  const units = unitsFor(k.registry, plugin, padding);
  const { title } = analysis;
  // The diagram's text entry reads the section from the config: hand it the resolved one.
  const ascii = Object.freeze({
    charset,
    padding,
    ...(maxWidth === undefined ? {} : { maxWidth }),
  });
  // The blocks (ADR-15), drawn in this charset and padding at the first lookup.
  const inner = blocksFor?.({
    format: 'ascii',
    styled,
    now: options?.now,
    ascii: { charset, padding },
  });
  const { embed: embedText } = k.blocks.lookup(
    inner,
    () => ctx.idPrefix,
    (w) => ctx.warn(w)
  );
  const {
    ctx,
    warnings,
    hooks: textHooks,
  } = makeContext(k, text, s, options, analysis, {
    units,
    engine: layered,
    measurer: cellMeasurer,
    width: maxWidth,
    text: {
      config: withAuthoredDiagramOptions(
        { ...prepared.config, ascii },
        authoredDiagramOption(analysis)
      ),
      ...(title !== undefined ? { title } : {}),
      ast: parse.ast,
      ...(styles && { styleCells: styles.mark }),
      ...(embedText ? { embedText } : {}),
    },
  });
  const textCtx = ctx as TextRenderContext;
  warnLayout(plugin, textCtx);
  // D86: postParse and postLayout run (LaidOut.units 'cell'); postRender, afterMount never.
  const run = textHooks.size === 0 ? undefined : textHooks.start(textCtx, plugin.id);
  const out = drawText(plugin, hook, parse.model, textCtx, run && { run, ast: parse.ast });
  const lines = out === '' ? [] : out.split('\n');
  const columns = lines.reduce((m, l) => Math.max(m, cellWidth(l)), 0);
  // D84: never cropped; say so when it still does not fit.
  if (maxWidth !== undefined && columns > maxWidth)
    ctx.warn({
      code: 'ASCII_TOO_WIDE',
      message: `The drawing is ${columns} columns wide; ascii.maxWidth is ${maxWidth}.`,
    });
  return {
    format: 'ascii',
    text: out,
    ...(styles && { styledRows: styles.rows(lines) }),
    columns,
    rows: lines.length,
    diagramType: prepared.diagramType,
    warnings,
  };
}

/**
 * Text output of block `id` whose type has none (ADR-15): its type in brackets, which the
 * host frames with the block's title, and one warning; the host's text output still succeeds.
 */
export function blockStandIn(type: string, id: string, styled?: boolean): BlockText {
  const text = `[${type}]`;
  return {
    text,
    columns: cellWidth(text),
    rows: 1,
    ...(styled && { styledRows: [[{ text, role: 'label' as const }]] }),
    warnings: [
      {
        code: 'ASCII_DROPPED',
        feature: 'embed',
        message: `Block "${id}" is a ${type}, which has no text output; it is drawn as a frame with its type.`,
      },
    ],
  };
}
