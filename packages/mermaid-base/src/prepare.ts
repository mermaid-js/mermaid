/**
 * The async side of one API object (DESIGN §3): `prepare`, `parse` and `preload` load what a
 * text needs, so the synchronous draw in `draw.ts` finds it ready.
 */
import { MermaidError, UnsupportedFormatError, type PluginFormat } from '@mermaid-js/core';
import { INTEGRATOR_ONLY_KEYS } from '@mermaid-js/core/config';
import { loadTheme, resolveThemeName } from '@mermaid-js/core/theme';
import type { Analysis, Parsed } from './analysis-cache.ts';
import { sectionOf } from './analyser.ts';
import type { ParseOptions, ParseResult12, PreloadRequest } from './api-types.ts';
import { directiveConfig, mergeInto, type Plain, type Snapshot } from './config-snapshot.ts';
import { loadFontTables, loadFor } from './draw-context.ts';
import { outsideBlocks } from './embeds.ts';
import { toMermaidError } from './errors.ts';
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
    const plugin = await k.registry.load(detected.id);
    // A lean parse: what `parse` returns reads no AST (DESIGN §4.2).
    const a = analyser.cache.get(text, s) ?? analyser.analysisOf(text, s, f, plugin).analysis;
    await (await k.blocks.load(a))?.prepare({ root: text, at: 0, a, s }, undefined);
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
      warnings: [...a.prepared.warnings],
    };
  } catch (e) {
    if (parseOptions?.suppressErrors) return false;
    const error = toMermaidError(e);
    k.parseErrorHandler?.(error);
    throw error;
  }
}

/** The loads one type of a `preload` request: plugin, its layout and part, and ascii. */
function loadType(
  k: Session,
  tasks: (Promise<unknown> | undefined)[],
  t: string,
  ascii: boolean | undefined
) {
  const { registry } = k;
  tasks.push(
    registry.load(t).then((p) => {
      if (!p)
        throw new MermaidError('UNSUPPORTED_DIAGRAM', `Diagram type "${t}" is not supported.`);
      // The plugin's own default engine (D284), or the type's (D534), comes with it.
      const layout = registry.layoutOf(t) ?? p.layoutEngine?.default;
      return Promise.all(
        [layout, registry.layoutPart(p, layout!)[0]].map((n) => n && registry.loadLayout(n))
      );
    })
  );
  if (ascii)
    tasks.push(
      registry.loadAscii(t).then((hook) => {
        if (!hook) throw new UnsupportedFormatError(t, 'ascii');
      })
    );
}

/** The theme loads of a `preload` request: `auto` needs its dark spec too. */
function loadThemes(tasks: (Promise<unknown> | undefined)[], names: readonly string[]): void {
  for (const name of names) {
    const choice = resolveThemeName(name);
    tasks.push(loadTheme(choice.name));
    if (choice.dark) tasks.push(loadTheme(choice.dark));
  }
}

export async function preload(k: Session, req: PreloadRequest): Promise<void> {
  const { registry } = k;
  if (k.discovery.pending) await k.discovery.settle();
  const tasks: (Promise<unknown> | undefined)[] = [];
  const ascii = req.formats?.includes('ascii');
  if (ascii) tasks.push(import('./ascii.ts').then((b) => void (k.textBackend = b)));
  for (const t of req.types ?? []) loadType(k, tasks, t, ascii);
  for (const l of req.layouts ?? []) tasks.push(registry.loadLayout(l));
  loadThemes(tasks, req.themes ?? []);
  const extLoads = (req.extensions ?? []).map((id) => k.lazy?.load(k, id));
  // Extensions' resources by kind: `math: true` loads what eager and loaded lazy extensions provide (D178).
  if (req.math) {
    tasks.push(
      Promise.all(extLoads).then(() =>
        Promise.all([
          ...k.hooks.provided('math').map((n) => n.load()),
          ...(k.lazy?.provided(k, 'math') ?? []).map((n) => n.load()),
        ])
      )
    );
  } else {
    tasks.push(...extLoads);
  }
  for (const name of req.iconPacks ?? []) tasks.push(k.iconPacks.load(name));
  tasks.push(loadFontTables(k, k.site));
  try {
    await Promise.all(tasks);
  } catch (e) {
    throw toMermaidError(e);
  }
}
