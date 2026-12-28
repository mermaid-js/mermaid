/**
 * One interaction feature (R-PLUG-9, D105, D811): everything about one interaction capability,
 * from collecting it in `postParse` (from an AST field or from the render context) to binding
 * it in `afterMount`. The plugin is a table of these (`FEATURES` in `index.ts`), so a new
 * feature is one new entry and one new file. A diagram that emits a field an entry already
 * reads (class `callback`, #158) needs no entry of its own.
 */
import type { ExtensionClaim, HookContext, MountContext } from '@mermaid-js/core';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import type { Scope } from './scope.ts';

/** What a feature binds for one render: `key` is its content, so equal keys bind once. */
export interface Plan {
  readonly key: string;
  /** `mount` is the adapter's way to read the text and draw again; absent when it has none. */
  bind(scope: Scope, mount?: MountContext): void;
}

export interface Feature<T> {
  /** The AST field it reads on any node kind (`callback`, `menu`). Omit for non-AST features. */
  readonly field?: string;
  /** What it claims, so the diagram does not warn about it; none for a feature of the svg. */
  readonly claim?: ExtensionClaim;
  /** This render's collector state, from the render context (URL options, config). */
  start(ctx: HookContext): T;
  /** One field value, as found on a node. Values of the wrong shape are skipped. */
  collect?(value: unknown, acc: T): void;
  /** The whole AST, once per render: for a feature that needs more than one field of a node. */
  read?(ast: AstNode, acc: T): void;
  /** What to bind, when the svg is mounted (`doc` for page lookups such as `details`). */
  plan(acc: T, doc: Document): Plan;
}

/** A feature with its state type erased, for the table. */
export type AnyFeature = Feature<unknown>;

export function defineFeature<T>(feature: Feature<T>): AnyFeature {
  return feature as unknown as AnyFeature;
}

/** A plain object (not null, not an array). */
export function isBag(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Gate for features that run only under `securityLevel: 'loose'` (D554, amended by D854).
 * Returns `true` when the render's level is `'loose'`; otherwise warns once with `code` and
 * `message` and returns `false`.
 */
export function looseGate(ctx: HookContext, code: string, message: string): () => boolean {
  const loose = ctx.securityLevel === 'loose';
  let warned = false;
  return () => {
    if (loose) return true;
    if (!warned) {
      warned = true;
      ctx.warn({ code, message });
    }
    return false;
  };
}
