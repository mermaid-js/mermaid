/**
 * The discovered-list seam of an API object (see discovery.ts): how the CDN plugin queue hands
 * plugins to the `createMermaid` instance it is connected to, without widening the public API.
 * Its state (D166) is a `DiscoveryQueue`: the registrations still in flight and the warnings
 * waiting for the next draw. `createMermaid` owns one and hands it the registry call.
 */
import type { Warning } from '@mermaid-js/core';
import type { Mermaid } from './api.ts';
import { why } from './errors.ts';
import { isNonEmpty, typeError } from './plugin-kind.ts';
import { skippedWarning, type DiscoveredPlugin, type SkippedPlugin } from './registry.ts';
import type { Session } from './session.ts';

/** How long a draw waits for a discovered registration still in flight. */
const ADD_TIME_LIMIT_MS = 5000;

/** Options of the discovered-list seam's `add`. */
export interface AddOptions {
  /** How long a draw waits for this registration; default 5 s. */
  readonly timeLimitMs?: number;
}

/** The discovered-list seam of one API object (see discovery.ts). */
export interface Seam {
  add(list: readonly DiscoveredPlugin[], options?: AddOptions): Promise<readonly Warning[]>;
}

/** Whether `p` settles before `deadline` (a time from `Date.now()`). */
function settlesBy(p: Promise<unknown>, deadline: number): Promise<boolean> {
  const left = deadline - Date.now();
  if (left <= 0) return Promise.resolve(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.then(
      () => true,
      () => true
    ),
    new Promise<boolean>((done) => (timer = setTimeout(() => done(false), left))),
  ]).finally(() => clearTimeout(timer));
}

/** One `PLUGIN_SKIPPED` warning per entry of `list`, each naming its package. */
function skippedAll(list: readonly DiscoveredPlugin[], reason: string): SkippedPlugin[] {
  return list.map((item) => {
    const { package: name } = item as { package?: unknown };
    return skippedWarning(isNonEmpty(name) ? name : '(unnamed)', reason);
  });
}

type Adding = readonly [list: readonly DiscoveredPlugin[], deadline: number, limit: number];

export class DiscoveryQueue implements Seam {
  /** The seam's warnings; they leave only once a draw that succeeds has them. */
  readonly skipped: Warning[] = [];
  // Additions still registering (the CDN queue's pushes), with the time each one's wait ends:
  // a draw waits for each until then, and renders without it after (one warning per entry).
  readonly #adding = new Map<Promise<unknown>, Adding>();
  readonly #register: (list: readonly DiscoveredPlugin[]) => Promise<readonly Warning[]>;
  readonly #clear: () => void;

  /**
   * `register`: the registry's `registerDiscovered`, with the hooks rebuilt after it.
   * `clear`: drops parsed texts.
   */
  constructor(
    register: (list: readonly DiscoveredPlugin[]) => Promise<readonly Warning[]>,
    clear: () => void
  ) {
    this.#register = register;
    this.#clear = clear;
  }

  /** Whether a draw must `settle()` first. */
  get pending(): boolean {
    return this.#adding.size > 0;
  }

  /** Waits for each addition until its deadline. */
  async settle(): Promise<void> {
    while (this.#adding.size > 0) {
      const [pending, [list, deadline, limit]] = this.#adding.entries().next().value!;
      if (!(await settlesBy(pending, deadline)) && this.#adding.delete(pending))
        this.skipped.push(
          ...skippedAll(list, `it did not finish within ${limit} ms; rendering without it.`)
        );
    }
  }

  /**
   * Registers `list`; draws wait for it at most `timeLimitMs`. Never rejects, and leaves
   * `adding` before its awaiter resumes, so a draw right after it does not wait.
   */
  add(
    list: readonly DiscoveredPlugin[],
    { timeLimitMs = ADD_TIME_LIMIT_MS }: AddOptions = {}
  ): Promise<readonly Warning[]> {
    this.#clear();
    const record = (warnings: readonly Warning[]): readonly Warning[] => {
      this.skipped.push(...warnings);
      return warnings;
    };
    // The cache is cleared again at the end: a draw during the wait may have filled it.
    const pending: Promise<readonly Warning[]> = this.#register(list)
      .then(record, (e: unknown) => record(skippedAll(list, `its registration failed: ${why(e)}`)))
      .finally(() => {
        this.#clear();
        this.#adding.delete(pending);
      });
    this.#adding.set(pending, [list, Date.now() + timeLimitMs, timeLimitMs]);
    return pending;
  }
}

/** Internal CDN `startOnLoad` control for an API object (D913). */
export interface StartOnLoadControl {
  setCdn(on: boolean): void;
}

const sessions = new WeakMap<object, Session>();

/** Registers the session of `api`; `createMermaid` calls it once. */
export function registerSeam(api: object, session: Session): void {
  sessions.set(api, session);
}

/** The session of `api`, an object `createMermaid` made. */
export function sessionOf(api: Mermaid): Session {
  return sessions.get(api) ?? typeError('Not a mermaid API object');
}
