/**
 * The async side of one API object (DESIGN §3): `prepare` and `parse` load what a
 * text needs, so the synchronous draw in `draw.ts` finds it ready.
 */
import { UnsupportedFormatError, type PluginFormat } from '@mermaid-js/core';
import type { Analysis, Parsed } from './analysis-cache.ts';
import type { Snapshot } from './config-snapshot.ts';
import { loadFontTables, loadFor } from './draw-context.ts';
import { rebuildHooks, type Session } from './session.ts';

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
  full = false
): Promise<Parsed> {
  const { analyser, registry } = k;
  if (k.discovery.pending) await k.discovery.settle();
  const ascii = checkFormat(k, text, s, format) === 'ascii';
  const hit = analyser.cache.get(text, s);
  let parsed: Parsed;
  if (hit) parsed = { analysis: hit, full: full ? hit.full() : undefined };
  else {
    const f = analyser.detectSupported(text, s, ascii);
    const plugin = await registry.load(f.detected.id);
    parsed = analyser.analysisOf(text, s, f, plugin, full || ascii);
  }
  const { analysis } = parsed;
  if (ascii) await loadText(k, analysis);
  await (
    await k.blocks.load(analysis)
  )?.prepare({ root: text, at: 0, a: analysis, s }, ascii ? 'ascii' : 'svg');
  await Promise.all([loadFor(k, analysis, ascii, s), ascii || loadFontTables(k, s)]);
  return parsed;
}
