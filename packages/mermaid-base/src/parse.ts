/**
 * Lazily loaded `mermaid.parse()` implementation, split from `prepare.ts` so `render()` and
 * `renderSync()` callers never load parse-only config merging code into the initial bundle.
 */
import { INTEGRATOR_ONLY_KEYS } from '@mermaid-js/core/config';
import type { ParseOutput } from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import type { ParseOptions, ParseResult12 } from './api-types.ts';
import { directiveConfig, mergeInto, type Plain } from './config-snapshot.ts';
import { toMermaidError } from './errors.ts';
import type { AnyPlugin, Detected } from './registry.ts';
import type { Session } from './session.ts';

export async function parseText(
  k: Session,
  text: string,
  parseOptions: ParseOptions | undefined,
  outsideBlocks: (pre: PreprocessResult, parse: ParseOutput<unknown>) => PreprocessResult,
  sectionOf: (detected: Detected, plugin?: AnyPlugin) => string | string[] | undefined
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
