import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { patchC4Oracle } from './c4/oracle-env.ts';
import { patchEventModelingOracle } from './eventmodeling/oracle-env.ts';
import { patchGanttOracle } from './gantt/oracle-env.ts';
import { patchQuadrantOracle } from './quadrant/oracle-env.ts';
import { patchSequenceOracle } from './sequence/oracle-env.ts';
import { patchXyChartOracle } from './xychart/oracle-env.ts';

/**
 * The `mermaid@12` oracle: parser + DB only, through v12's diagram API, with no DOM.
 *
 * v12 sanitises label text with DOMPurify, which has no `sanitize`/`addHook` without a
 * `window`. We patch v12's own DOMPurify instance to identity functions before mermaid runs,
 * so the oracle yields the pre-sanitise model text (the form v13 stores). Sanitising is
 * covered by the security suites, not by parity.
 */
/**
 * The `mermaid@12` the capture is taken from, which `mermaid-v12` is pinned to. The capture
 * command (`capture/cli.ts`) refuses any other.
 */
export const V12_VERSION = '12.4.1';

export type OracleResult =
  | { accepted: true; diagramType: string; db: unknown }
  | { accepted: false; diagramType?: undefined; error: string };

export interface Oracle {
  /** mermaid@12 version in use. */
  version: string;
  /**
   * Parse one source. The returned `db` is only valid until the next call. `config` is set
   * as the site config (as `mermaid.initialize` does) for this parse only, e.g.
   * `{ securityLevel: 'loose' }`, which diagram text cannot set.
   */
  parse(text: string, config?: Record<string, unknown>): Promise<OracleResult>;
  /**
   * v12's `detectType` on the text, or `undefined` where it detects no diagram. It is
   * the detection `parse` makes first, and an accepted parse's `diagramType` is its result,
   * without the parse's cost: a spec over one type's sources narrows a large corpus with it
   * before parsing (#644).
   */
  detect(text: string): string | undefined;
  /**
   * v12's `mermaid.parse`, after a reset: accepted with the config its directives and front
   * matter set, or rejected (`preprocess.spec.ts` through the capture, #1618). Only the live
   * oracle the capture command loads has it.
   */
  parseApi?(text: string): Promise<{ accepted: true; config: V12Config } | { accepted: false }>;
  /**
   * v12's own markdown splitter, `markdownToLines`, from the chunk of its core build that
   * exports it (`labels.spec.ts` through the capture, #1618). Only the live oracle has it.
   */
  markdownToLines?(markdown: string): Promise<V12Word[][]>;
}

/** The config v12's `parse` reports. */
export type V12Config = { theme?: string } & Record<string, unknown>;

/** A word of v12's `markdownToLines`. */
export interface V12Word {
  content: string;
  type: 'normal' | 'strong' | 'em';
}

interface MermaidV12 {
  parse(text: string): Promise<{ config?: V12Config }>;
  detectType(text: string): string;
  initialize(config: Record<string, unknown>): void;
  mermaidAPI: {
    getDiagramFromText(text: string): Promise<{ type: string; db: unknown }>;
    reset(): void;
  };
}

const identityPurify = {
  sanitize: (text: unknown) => text,
  // DOMPurify's hook and config calls change nothing when sanitising is the identity.
  addHook: () => undefined,
  removeHook: () => undefined,
  removeHooks: () => undefined,
  removeAllHooks: () => undefined,
  setConfig: () => undefined,
  clearConfig: () => undefined,
  isSupported: true,
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

let loading: Promise<Oracle> | undefined;

/** Load (once) and return the oracle. */
export function loadOracle(): Promise<Oracle> {
  loading ??= load();
  return loading;
}

async function load(): Promise<Oracle> {
  const require = createRequire(import.meta.url);
  const pkgDir = realpathSync(dirname(require.resolve('mermaid-v12/package.json')));
  const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as {
    version: string;
  };
  // pnpm puts v12's own dependencies next to it, so this is the instance mermaid imports.
  const purifyDir = join(dirname(pkgDir), 'dompurify');
  const purifyPkg = JSON.parse(readFileSync(join(purifyDir, 'package.json'), 'utf8')) as {
    exports: { '.': { import: { default: string } } };
  };
  const purifyUrl = pathToFileURL(join(purifyDir, purifyPkg.exports['.'].import.default)).href;
  const purify = ((await import(purifyUrl)) as { default: object }).default;
  Object.assign(purify, identityPurify);

  const mermaid = ((await import('mermaid-v12')) as unknown as { default: MermaidV12 }).default;
  // Registers v12's diagrams; getDiagramFromText needs that first.
  await mermaid.parse('flowchart LR\n  A');
  // Box colours need `window.CSS` (sequence/oracle-env.ts).
  await patchSequenceOracle(mermaid);
  // The quadrant DB hides its builder's data; record the grammar's calls (quadrant/oracle-env.ts).
  await patchQuadrantOracle(mermaid);
  // Gantt acceptance includes `getTasks()`, and its clicks are recorded (gantt/oracle-env.ts).
  await patchGanttOracle(mermaid);
  // XY chart acceptance includes having a plot, as v12's render requires (xychart/oracle-env.ts).
  await patchXyChartOracle(mermaid);
  // C4: accessibility values cleared per parse, relation ends checked as v12's render did
  // (c4/oracle-env.ts).
  await patchC4Oracle(mermaid);
  // Event modeling's AST, kept for model parity (eventmodeling/oracle-env.ts).
  await patchEventModelingOracle(mermaid);

  let markdown: Promise<V12Markdown> | undefined;
  return {
    version,
    async parseApi(text) {
      mermaid.mermaidAPI.reset();
      try {
        return { accepted: true, config: (await mermaid.parse(text)).config ?? {} };
      } catch {
        return { accepted: false };
      }
    },
    async markdownToLines(text) {
      markdown ??= loadV12Markdown(pkgDir);
      return (await markdown).markdownToLines(text);
    },
    detect(text) {
      try {
        return mermaid.detectType(text);
      } catch {
        return undefined;
      }
    },
    async parse(text, config) {
      if (config) mermaid.initialize(config);
      // Directives and front matter mutate v12's global config; start every input clean.
      mermaid.mermaidAPI.reset();
      try {
        const diagram = await mermaid.mermaidAPI.getDiagramFromText(text);
        return { accepted: true, diagramType: diagram.type, db: diagram.db };
      } catch (error) {
        return { accepted: false, error: errorMessage(error) };
      } finally {
        if (config) mermaid.initialize({});
      }
    },
  };
}

interface V12Markdown {
  markdownToLines(markdown: string): V12Word[][];
}

/** v12's own markdown splitter, from the chunk of its core build that exports it. */
async function loadV12Markdown(pkgDir: string): Promise<V12Markdown> {
  const dir = join(pkgDir, 'dist', 'chunks', 'mermaid.core');
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.mjs')) continue;
    if (!/^\s*markdownToLines,$/m.test(readFileSync(join(dir, file), 'utf8'))) continue;
    return (await import(pathToFileURL(join(dir, file)).href)) as V12Markdown;
  }
  throw new Error('markdownToLines not found in mermaid@12');
}
