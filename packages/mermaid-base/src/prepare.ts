/**
 * The async side of one API object (DESIGN §3): `prepare` and `parse` load what a
 * text needs, so the synchronous draw in `draw.ts` finds it ready.
 */
import { UnsupportedFormatError, type PluginFormat } from '@mermaid-js/core';
import { INTEGRATOR_ONLY_KEYS } from '@mermaid-js/core/config';
import type { Analysis, Parsed } from './analysis-cache.ts';
import { sectionOf } from './analyser.ts';
import type { ParseOptions, ParseResult12 } from './api-types.ts';
import { directiveConfig, mergeInto, type Plain, type Snapshot } from './config-snapshot.ts';
import { loadFontTables, loadFor } from './draw-context.ts';
import { outsideBlocks } from './embeds.ts';
import { cloneWarning, toMermaidError } from './errors.ts';
import { rebuildHooks, type Session } from './session.ts';
import type { FontBudget } from './web-fonts.ts';

/** Loads the lazy-extension helper chunk once if any registered extension is lazy (D911). */
export async function loadLazy(k: Session): Promise<void> {
  const list = k.registry.extensions();
  if (!k.lazy && list.some((e) => 'load' in e)) k.lazy = await import('./lazy.ts');
  if (k.lazy) k.lazy.rebuild(k);
  else rebuildHooks(k, list);
}

/** Loads the ascii entry and the text backend (D76, D80): only for `format: 'ascii'`. */
export async function loadText(k: Session, a: Analysis): Promise<void> {
  k.analyser.checkText(a.detected);
  const [hook, backend] = await Promise.all([
    k.registry.loadAscii(a.plugin.id),
    k.textBackend ?? import('./ascii.ts'),
  ]);
  k.textBackend = backend;
  if (!hook) throw new UnsupportedFormatError(a.detected.type, 'ascii');
}

/** `svg` or `ascii`; anything else is an `UnsupportedFormatError` in both phases (D80). */
export function checkFormat(k: Session, text: string, s: Snapshot, f = 'svg'): PluginFormat {
  if (f === 'svg' || f === 'ascii') return f;
  let type = 'unknown';
  try {
    type = k.analyser.detect(text, s).detected.type;
  } catch {
    // The format error wins over whatever else is wrong with the text.
  }
  throw new UnsupportedFormatError(type, f);
}

/** The analysis of `text` with what it draws with loaded; `full` adds the full parse. */
export async function prepareWith(
  k: Session,
  text: string,
  s: Snapshot,
  format?: string,
  full = false,
  skipFonts?: boolean
): Promise<Parsed> {
  const { analyser, registry } = k;
  if (k.discovery.pending) await k.discovery.settle();
  const ascii = checkFormat(k, text, s, format) === 'ascii';
  const hit = analyser.cache.get(text, s);
  let parsed: Parsed;
  if (hit) parsed = { analysis: hit, full: full ? hit.full() : undefined };
  else {
    const f = analyser.detectSupported(text, s, ascii);
    const plugin = await registry.load(f.detected.id, text);
    parsed = analyser.analysisOf(text, s, f, plugin, full || ascii);
  }
  const { analysis } = parsed;
  const fontBudget: FontBudget | undefined =
    !ascii &&
    !skipFonts &&
    !s.options.deterministic &&
    (globalThis as { document?: { fonts?: { size?: number } } }).document?.fonts?.size
      ? {}
      : undefined;
  if (ascii) await loadText(k, analysis);
  await (
    await k.blocks.load(analysis)
  )?.prepare({ root: text, at: 0, a: analysis, s }, ascii ? 'ascii' : 'svg', fontBudget);
  await Promise.all([loadFor(k, analysis, ascii, s), ascii || loadFontTables(k, s)]);
  if (fontBudget)
    await import('./web-fonts.ts').then(
      (m) => m.default(analysis, fontBudget),
      () => undefined
    );
  return parsed;
}

export async function parseText(
  k: Session,
  text: string,
  parseOptions?: ParseOptions
): Promise<ParseResult12 | false> {
  const { analyser } = k;
  if (k.discovery.pending) await k.discovery.settle();
  const s = k.site;
  try {
    const f = analyser.detectSupported(text, s, false);
    const { detected, pre } = f;
    const plugin = await k.registry.load(detected.id, text);
    // A lean parse: what `parse` returns reads no AST (DESIGN §4.2).
    const a = analyser.cache.get(text, s) ?? analyser.analysisOf(text, s, f, plugin).analysis;
    const inBlocks = await (
      await k.blocks.load(a)
    )?.prepare({ root: text, at: 0, a, s }, undefined);
    const config: Plain = {};
    const front = pre.frontMatter?.config;
    for (const c of [
      ...(front ? [front] : []),
      ...directiveConfig(outsideBlocks(pre, a.prepared.parse), sectionOf(detected, plugin)),
    ])
      mergeInto(config, c as Plain);
    for (const key of INTEGRATOR_ONLY_KEYS) delete config[key];
    return {
      diagramType: a.prepared.diagramType,
      config: config as ParseResult12['config'],
      warnings: [...a.prepared.warnings, ...(inBlocks ?? [])].map(cloneWarning),
    };
  } catch (e) {
    if (parseOptions?.suppressErrors) return false;
    const error = toMermaidError(e);
    k.parseErrorHandler?.(error);
    throw error;
  }
}
