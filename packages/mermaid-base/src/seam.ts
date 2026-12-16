/**
 * The discovered-list seam of an API object (see discovery.ts): how the CDN plugin queue hands
 * plugins to the `createMermaid` instance it is connected to, without widening the public API.
 * Its state (D166) is a `DiscoveryQueue`: the registrations still in flight and the warnings
 * waiting for the next draw. `createMermaid` owns one and hands it the registry call.
 */
import type { Warning } from '@mermaid-js/core';
import type { Mermaid } from './api.ts';
import type { DiscoveredPlugin, DiscoveryBatch } from './registry-types.ts';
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

export class DiscoveryQueue implements Seam {
  /** The seam's warnings; they leave only once a draw that succeeds has them. */
  readonly skipped: Warning[] = [];
  // Additions still registering (the CDN queue's pushes), with the time each one's wait ends:
  // a draw waits for each until then, and renders without it after (one warning per entry).
  readonly #adding = new Map<Promise<unknown>, DiscoveryBatch>();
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
    if (this.#adding.size === 0) return;
    const { settleDiscovery } = await import('./registry-register.ts');
    await settleDiscovery(this.#adding, this.skipped);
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
    // The cache is cleared again at the end: a draw during the wait may have filled it.
    const pending: Promise<readonly Warning[]> = this.#register(list)
      .then(
        (warnings) => {
          this.skipped.push(...warnings);
          return warnings;
        },
        async (e: unknown): Promise<readonly Warning[]> => {
          const { skippedFailed } = await import('./registry-register.ts');
          const failed = skippedFailed(list, e);
          this.skipped.push(...failed);
          return failed;
        }
      )
      .finally(() => {
        this.#clear();
        this.#adding.delete(pending);
      });
    this.#adding.set(pending, { list, deadline: Date.now() + timeLimitMs, limit: timeLimitMs });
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
  const session = sessions.get(api);
  if (!session) throw new TypeError('Not a mermaid API object');
  return session;
}
