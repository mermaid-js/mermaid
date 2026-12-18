/**
 * What kind of plugin a `registerPlugins` input is (D920): its `kind` tag, else its members.
 */
import { readManifest } from '@mermaid-js/core';
import type { LayoutLoader, ManifestPlugin, MermaidPlugin } from './registry.ts';

export type Kind = 'plugin' | 'lazy' | 'manifest' | 'extension' | 'layout';

/**
 * Members only a diagram has: an untagged plugin with any of them is checked as a diagram. A
 * `loader` makes a lazy diagram or a layout, which `kindOf` tells apart first.
 */
const DIAGRAM_MEMBERS = 'detector parse render layoutKind'.split(' ');

/** Throws a `TypeError` with `message`. */
export function typeError(message: string): never {
  throw new TypeError(message);
}

/** Whether `value` is a non-empty string. */
export const isNonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

/**
 * A plugin's kind (D920): its `kind` tag, else its members. An untagged plugin with any diagram
 * member is a diagram, so `checkDiagram` names what it lacks instead of it passing as an
 * extension that never runs.
 */
export function kindOf(def: MermaidPlugin): Kind {
  if ('manifest' in def) return 'manifest';
  const tag = (def as { kind?: unknown }).kind;
  if (tag !== undefined) {
    if (tag === 'extension' || tag === 'layout') return tag;
    if (tag === 'diagram') return 'loader' in def ? 'lazy' : 'plugin';
    typeError(`Unknown plugin kind ${JSON.stringify(tag)}`);
  }
  if ('loader' in def) return 'name' in def && !('id' in def) ? 'layout' : 'lazy';
  return DIAGRAM_MEMBERS.some((m) => m in def) ? 'plugin' : 'extension';
}

/**
 * `registerExternalDiagrams` (D920): throws for a plugin that is not a diagram, naming it by its
 * id or name, before any registers.
 */
export function refuseNonDiagrams(defs: readonly MermaidPlugin[]): void {
  for (const def of defs) {
    const kind = kindOf(def);
    const m = kind === 'manifest' ? readManifest((def as ManifestPlugin).manifest) : undefined;
    if (m ? m.plugin === 'diagram' : kind !== 'extension' && kind !== 'layout') continue;
    const d = (m ?? def) as { id?: string; name?: string; names?: readonly string[] };
    typeError(
      `"${d.id ?? d.name ?? d.names?.[0] ?? m?.plugin ?? kind}" is not a diagram: register it with registerPlugins`
    );
  }
}

/** Throws unless each of `members` is a function of `p`, which `what` names. */
export function needs(what: string, p: object, members: readonly string[]): void {
  for (const m of members)
    if (typeof (p as Record<string, unknown>)[m] !== 'function')
      typeError(`${what}: ${m} must be a function`);
}

/** Throws unless `l` has a non-empty string name and a loader function. */
export function checkLayout(l: LayoutLoader): void {
  if (!isNonEmpty(l.name)) typeError('A layout loader needs a non-empty string name');
  needs(`Layout "${l.name}"`, l, ['loader']);
}
