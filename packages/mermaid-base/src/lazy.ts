/**
 * Lazily loaded extension runtime (DESIGN §12.2, D911).
 *
 * Dynamically imported by `api.ts` only when a `LazyExtension` is registered, keeping plain
 * `mermaid`'s static core closure within budget (R-PERF-8). Holds per-Session WeakMaps so
 * loaded plugin bodies never leak across `createMermaid()` instances and keep zero module state.
 */
import {
  MermaidError,
  type ExtensionNeed,
  type LazyExtension,
  type Resource,
  type ResourceRequest,
} from '@mermaid-js/core';
import type { Analysis } from './analysis-cache.ts';
import type { ExtensionPlugin } from './api-types.ts';
import type { Snapshot } from './config-snapshot.ts';
import { layoutName, type RegisteredExtension } from './registry.ts';
import type { Hooks, Session } from './session.ts';

interface LazyState {
  readonly loaded: WeakMap<LazyExtension, ExtensionPlugin>;
  readonly loading: WeakMap<LazyExtension, Promise<void>>;
  claims: readonly string[];
}

const states = new WeakMap<Session, LazyState>();

function stateOf(k: Session): LazyState {
  let s = states.get(k);
  if (!s) {
    s = { loaded: new WeakMap(), loading: new WeakMap(), claims: [] };
    states.set(k, s);
  }
  return s;
}

export const isLazyExtension = (e: RegisteredExtension): e is LazyExtension =>
  typeof (e as Partial<LazyExtension>).load === 'function';

function makeRunner(k: Session, list: readonly ExtensionPlugin[], own?: ExtensionPlugin): Hooks {
  const Ctor = k.hooks.constructor as new () => Hooks;
  const runner = new Ctor();
  for (const e of list) runner.register(e);
  if (own) runner.register(own);
  return runner;
}

/** Rebuilds `k.hooks` (eager only) and `claims` (eager + lazy) in D166 order. */
export function rebuild(k: Session): void {
  const s = stateOf(k);
  k.extensionList = k.registry.extensions();
  const eager = k.extensionList.filter((e): e is ExtensionPlugin => !isLazyExtension(e));
  s.claims = [...new Set(k.extensionList.flatMap((e) => e.claims ?? []))];
  const runner = makeRunner(k, eager);
  runner.claims = () => s.claims;
  k.hooks = runner;
  k.layoutRunners.clear();
}

/** Builds a `ResourceRequest` for lazy extension predicates and extension resource checks. */
function requestOf(k: Session, a: Analysis, ascii: boolean, s: Snapshot): ResourceRequest {
  const { parse, config } = a.prepared;
  const { plugin } = a;
  return {
    iconPacks: k.iconPacks,
    config,
    format: ascii ? 'ascii' : 'svg',
    diagram: plugin.id,
    source: a.source,
    deterministic: s.options.deterministic,
    labels: plugin.labels && (() => plugin.labels!(parse.model)),
    icons: plugin.icons && (() => plugin.icons!(parse.model)),
    ast: plugin.leanParse ? undefined : () => a.full().ast,
  };
}

function evalNeeds(e: LazyExtension, a: Analysis, req: ResourceRequest): boolean {
  try {
    return Boolean(e.needs(a.prepared.parse, req));
  } catch (err) {
    if (err instanceof MermaidError) throw err;
    const why = err instanceof Error ? err.message : String(err);
    throw new MermaidError('INTERNAL', `Extension "${e.id}" failed in needs: ${why}`, {
      cause: err,
    });
  }
}

export interface ResolvedLazy {
  readonly hooks: Hooks;
  readonly needs: readonly ExtensionNeed[];
  readonly dataAst: boolean;
}

function layoutExtensionOf(k: Session, a: Analysis, ascii: boolean): ExtensionPlugin | undefined {
  if (ascii || a.plugin.layoutKind !== 'graph') return undefined;
  return k.registry.layoutEntry(layoutName(a.prepared.config, a.plugin))?.extension;
}

function runnerFor(
  k: Session,
  active: readonly ExtensionPlugin[],
  own: ExtensionPlugin | undefined,
  anyLazy: boolean
): Hooks {
  if (anyLazy) return makeRunner(k, active, own);
  if (!own) return k.hooks;
  let cached = k.layoutRunners.get(own);
  if (!cached) {
    cached = makeRunner(k, active, own);
    k.layoutRunners.set(own, cached);
  }
  return cached;
}

/**
 * Resolves the active `HookRunner`, all resource needs (including unloaded lazy extensions as
 * `{ kind: 'extension', name }`), and `dataAst` for one render of `a` (D911).
 */
export function hooks(k: Session, a: Analysis, ascii: boolean, s: Snapshot): ResolvedLazy {
  const state = stateOf(k);
  const req = requestOf(k, a, ascii, s);
  const own = layoutExtensionOf(k, a, ascii);
  const active: ExtensionPlugin[] = [];
  const missing: ExtensionNeed[] = [];
  let anyLazy = false;
  for (const e of k.extensionList) {
    if (!isLazyExtension(e)) {
      active.push(e);
      continue;
    }
    if (!evalNeeds(e, a, req)) continue;
    const p = state.loaded.get(e);
    if (p) {
      active.push(p);
      anyLazy = true;
    } else {
      const id = e.id;
      missing.push({ resource: { kind: 'extension', name: id }, load: () => load(k, id) });
    }
  }
  const activeHooks = runnerFor(k, active, own, anyLazy);
  const needs = [
    ...missing,
    ...(activeHooks.size === 0 ? [] : activeHooks.resources(a.prepared.parse, req)),
  ];
  const dataAst = s.options.output?.dataAst ?? (!a.plugin.leanParse || activeHooks.readsAst);
  return { hooks: activeHooks, needs, dataAst };
}

/** Loads lazy extension `id` once per Session; rejects with `MermaidError('INTERNAL')` on failure. */
export function load(k: Session, id: string): Promise<void> {
  const state = stateOf(k);
  const e = k.extensionList.find((x): x is LazyExtension => isLazyExtension(x) && x.id === id);
  if (!e || state.loaded.has(e)) return Promise.resolve();
  let p = state.loading.get(e);
  if (!p) {
    p = Promise.resolve()
      .then(() => e.load())
      .then((m) => {
        const obj = m as { id?: unknown; default?: unknown; extension?: unknown } | null;
        const body = (typeof obj?.id === 'string' ? obj : (obj?.default ?? obj?.extension)) as
          | ExtensionPlugin
          | undefined;
        if (!body || body.id !== id)
          throw new TypeError(`Extension "${id}" resolved to "${String(body?.id)}"`);
        state.loaded.set(e, body);
      })
      .catch((err: unknown) => {
        if (err instanceof MermaidError) throw err;
        const why = err instanceof Error ? err.message : String(err);
        throw new MermaidError('INTERNAL', `Extension "${id}" failed to load: ${why}`, {
          cause: err,
        });
      })
      .finally(() => void state.loading.delete(e));
    state.loading.set(e, p);
  }
  return p;
}

/** Resource loads provided by already-loaded lazy extensions for `kind` (used by `preload()`). */
export function provided(k: Session, kind: Resource['kind']): readonly ExtensionNeed[] {
  const state = stateOf(k);
  const loaded: ExtensionPlugin[] = [];
  for (const e of k.extensionList) {
    const body = isLazyExtension(e) ? state.loaded.get(e) : undefined;
    if (body) loaded.push(body);
  }
  return loaded.length === 0 ? [] : makeRunner(k, loaded).provided(kind);
}

/**
 * Loads `base` (layout, themes, diagram resources), any needed unloaded lazy extensions, and
 * active extension resources. When any lazy extension loads, runs a second pass so resources it
 * declares (such as D858 images or D294 icon packs) load within the same `prepare()`.
 */
export async function prepare(
  k: Session,
  a: Analysis,
  ascii: boolean,
  s: Snapshot,
  base: Promise<void>
): Promise<void> {
  // Observe `base` before evaluating `needs()` predicates so a throwing predicate never leaves a
  // rejecting layout/theme loader as an unhandled rejection.
  base.catch(() => undefined);
  const first = hooks(k, a, ascii, s);
  const hadMissingExt = first.needs.some((n) => n.resource.kind === 'extension');
  await Promise.all([base, ...first.needs.map((n) => n.load())]);
  if (hadMissingExt) {
    const after = hooks(k, a, ascii, s);
    await Promise.all(after.needs.map((n) => n.load()));
  }
}

export interface LazyExtBackend {
  readonly rebuild: typeof rebuild;
  readonly hooks: typeof hooks;
  readonly load: typeof load;
  readonly provided: typeof provided;
  readonly prepare: typeof prepare;
}
