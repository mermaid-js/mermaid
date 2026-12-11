/**
 * The discovered-list seam of an API object (see discovery.ts): how the CDN plugin queue hands
 * plugins to the `createMermaid` instance it is connected to, without widening the public API.
 * Its state (D166) is a `DiscoveryQueue`: the registrations still in flight and the warnings
 * waiting for the next draw. `createMermaid` owns one and hands it the registry call.
 */
import type { Warning } from '@mermaid-js/core';
import type { Mermaid } from './api.ts';
import type { DiscoveredPlugin, SkippedPlugin } from './registry.ts';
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

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** One `PLUGIN_SKIPPED` warning per entry of `list`, each naming its package. */
function skippedAll(list: readonly DiscoveredPlugin[], reason: string): SkippedPlugin[] {
  return list.map((item) => {
    const { package: name } = item as { package?: unknown };
    const pkg = typeof name === 'string' && name !== '' ? name : '(unnamed)';
    return {
      code: 'PLUGIN_SKIPPED',
      message: `Plugin package "${pkg}" was skipped: ${reason}`,
      package: pkg,
    };
  });
}

interface Adding {
  readonly list: readonly DiscoveredPlugin[];
  readonly deadline: number;
  readonly limit: number;
}

export class DiscoveryQueue implements Seam {
  /** The seam's warnings; they leave only once a draw that succeeds has them. */
  readonly skipped: Warning[] = [];
  // Additions still registering (the CDN queue's pushes), with the time each one's wait ends:
  // a draw waits for each until then, and renders without it after (one warning per entry).
  private readonly adding = new Map<Promise<unknown>, Adding>();

  /**
   * `register`: the registry's `registerDiscovered`, with the hooks rebuilt after it.
   * `clear`: drops parsed texts.
   */
  constructor(
    private readonly register: (list: readonly DiscoveredPlugin[]) => Promise<readonly Warning[]>,
    private readonly clear: () => void
  ) {}

  /** Whether a draw must `settle()` first. */
  get pending(): boolean {
    return this.adding.size > 0;
  }

  /** Waits for each addition until its deadline. */
  async settle(): Promise<void> {
    while (this.adding.size > 0) {
      const [pending, { list, deadline, limit }] = this.adding.entries().next().value!;
      if (!(await settlesBy(pending, deadline)) && this.adding.delete(pending))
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
    this.clear();
    // The cache is cleared again at the end: a draw during the wait may have filled it.
    const pending: Promise<readonly Warning[]> = this.register(list)
      .then(
        (warnings) => {
          this.skipped.push(...warnings);
          return warnings;
        },
        (e: unknown): readonly Warning[] => {
          const failed = skippedAll(list, `its registration failed: ${why(e)}`);
          this.skipped.push(...failed);
          return failed;
        }
      )
      .finally(() => {
        this.clear();
        this.adding.delete(pending);
      });
    this.adding.set(pending, { list, deadline: Date.now() + timeLimitMs, limit: timeLimitMs });
    return pending;
  }
}

/** Internal CDN `startOnLoad` control for an API object (D911). */
export interface StartOnLoadControl {
  enableCdn(): void;
  disable(): void;
}

const sessions = new WeakMap<object, { session: Session; startOnLoad?: StartOnLoadControl }>();

/** Registers the session and `startOnLoad` control of `api`; `createMermaid` calls it once. */
export function registerSeam(
  api: object,
  session: Session,
  startOnLoad?: StartOnLoadControl
): void {
  sessions.set(api, { session, startOnLoad });
}

/** The session of `api`, an object `createMermaid` made. */
export function sessionOf(api: Mermaid): Session {
  const entry = sessions.get(api);
  if (!entry) throw new TypeError('Not a mermaid API object');
  return entry.session;
}

/** The internal `startOnLoad` control of `api`, if `createMermaid` made it. */
export function startOnLoadOf(api: Mermaid): StartOnLoadControl | undefined {
  return sessions.get(api)?.startOnLoad;
}
