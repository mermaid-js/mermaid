/**
 * Builds a type's capture lines (`format.ts`) by running each corpus item through v12, once per
 * kind. The oracle is a parameter: the command (`cli.ts`) passes the live `mermaid@12`, the
 * specs a stand-in, so no spec loads v12 (D863).
 */
import { inputHash } from '../divergences.ts';
import { captureGrammar } from '../grammar-capture.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem, DiagramAdapter } from '../types.ts';
import { Fields } from './fields.ts';
import { captureSymbols } from '../symbols-capture.ts';
import { grammarCaptureOf, symbolsCaptureOf } from './sources.ts';
import { captureLabels } from '../labels-capture.ts';
import { compareIds, KIND_ORDER, kindApplies, packModel, settingField } from './format.ts';
import type {
  CaptureKind,
  CaptureKinds,
  CaptureLine,
  CapturedAdapterModel,
  Setting,
} from './format.ts';

/**
 * A result some spec needs under a setting as well as plainly (`format.ts`, "Settings"): for
 * each item `of` gives a setting for, `parse` and `model` are captured again with the oracle
 * `oracle` makes for that setting, in the fields `parse@…` and `model@…`.
 */
export interface CaptureSettingRule {
  of(item: CorpusItem): Setting | undefined;
  oracle(setting: Setting, oracle: Oracle): Promise<Oracle>;
}

/** What the capturers are given besides the item and the oracle. */
export interface CaptureContext {
  /** The type whose capture the items are of (`undefined` where a spec captures items of none). */
  type?: string;
  /**
   * The parity adapters whose v12 model the `model` kind records: every suite's
   * (`PARITY_SUITES`). The command passes them; the registry guarantees one per v12 type.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters of any model type
  adapters: readonly DiagramAdapter<any>[];
  /** The settings to capture besides the plain fields (`<type>/model-capture.ts`). */
  settings?: readonly CaptureSettingRule[];
  /**
   * What the `tokens` kind records for an item of `type` (T2 #1608): the command passes
   * `captureTokens` (`tokens-capturer.ts`), which runs v12's lexers. Without it a line has no
   * `tokens`.
   */
  tokens?: (
    item: CorpusItem,
    type: string
  ) => Promise<CaptureKinds['tokens'] | Fields<CaptureKinds['tokens']>>;
}

/**
 * What one kind records for one item of `type`'s capture (`undefined` where a spec captures
 * items of no type). A ticket that adds a kind (`format.ts`) adds its capturer here. It must
 * leave the oracle as it found it: items run one after another.
 */
type Capturers = {
  [K in Exclude<CaptureKind, 'tokens'>]: (
    item: CorpusItem,
    oracle: Oracle,
    context: CaptureContext
  ) => Promise<CaptureKinds[K]>;
} & {
  /** Fields per setting (`Fields`), or nothing where the context brings no lexer capturer. */
  tokens(
    item: CorpusItem,
    oracle: Oracle,
    context: CaptureContext
  ): Promise<CaptureKinds['tokens'] | Fields<CaptureKinds['tokens']> | undefined>;
};

/**
 * v12's model of `source` as `adapter` reads it: parsed with the adapter's config for the
 * source (`v12ConfigFor`, else `v12Config`), normalised with `normaliseV12` at once (v12's DB
 * may be a singleton), before any bridge. The runner's live path and the capturer share it.
 */
export async function v12AdapterModel(
  adapter: DiagramAdapter<unknown>,
  source: string,
  oracle: Oracle
): Promise<CapturedAdapterModel> {
  const config = adapter.v12ConfigFor?.(source) ?? adapter.v12Config;
  const result = await oracle.parse(source, config);
  return result.accepted ? { model: adapter.normaliseV12(result.db) } : { error: result.error };
}

export const CAPTURERS: Capturers = {
  async parse(item, oracle) {
    const result = await oracle.parse(item.source);
    return result.accepted
      ? { accepted: true, diagramType: result.diagramType }
      : { accepted: false, error: result.error };
  },
  async model(item, oracle, { adapters }) {
    if (adapters.length === 0) return {};
    const verdict = await oracle.parse(item.source);
    if (!verdict.accepted) return {};
    const models: Record<string, CapturedAdapterModel> = {};
    for (const adapter of adapters.filter((a) => a.v12Types.includes(verdict.diagramType))) {
      const result = await v12AdapterModel(adapter, item.source, oracle);
      try {
        models[adapter.id] = 'model' in result ? { model: packModel(result.model) } : result;
      } catch (error) {
        throw new Error(`"${item.id}", ${adapter.id}: ${(error as Error).message}`);
      }
    }
    return models;
  },
  // What the type's grammar specs ask beyond the parse (`<type>/grammar/capture.ts`).
  tokens(item, _oracle, { type, tokens }) {
    if (!tokens) return Promise.resolve(undefined);
    if (type === undefined) throw new Error('tokens: a capture of no type has no lexer');
    return tokens(item, type);
  },
  async grammar(item, oracle, { type }) {
    const asks = type === undefined ? undefined : (await grammarCaptureOf(type))?.v12;
    return captureGrammar(item, oracle, asks ?? {});
  },
  // What the type's symbols specs read of v12's DB (`<type>/symbols-capture.ts`).
  async symbols(item, oracle, { type }) {
    const capture = type === undefined ? undefined : await symbolsCaptureOf(type);
    return capture ? captureSymbols(item, oracle, capture) : null;
  },
  // v12's `detectType` of a detection case (`detection-cases.ts`).
  detect(item, oracle) {
    return Promise.resolve(oracle.detect(item.source) ?? null);
  },
  // v12's `parse` of a directive or front-matter case (`preprocess-cases.ts`): the theme it set.
  async preprocess(item, oracle) {
    if (!oracle.parseApi) throw new Error('preprocess: the oracle has no parseApi');
    const result = await oracle.parseApi(item.source);
    if (!result.accepted) return { accepted: false };
    const { theme } = result.config;
    return theme === undefined ? { accepted: true } : { accepted: true, theme };
  },
  // The labels of v12's flowchart DB (`labels-capture.ts`).
  labels: (item, oracle) => captureLabels(item, oracle),
};

/**
 * One line per id of `items`, with every kind of {@link CAPTURERS}, sorted by id, and the
 * fields of each setting of `context.settings` that applies. An id met twice with one source is
 * captured once; an id met with two sources is an error, since the capture could not tell a spec
 * which one it holds.
 */
export async function captureItems(
  items: Iterable<CorpusItem>,
  oracle: Oracle,
  context: CaptureContext
): Promise<CaptureLine[]> {
  const sources = new Map<string, string>();
  for (const { id, source } of items) {
    const other = sources.get(id);
    if (other !== undefined && other !== source) throw new Error(`"${id}" has two sources`);
    sources.set(id, source);
  }
  const lines: CaptureLine[] = [];
  for (const [id, source] of [...sources].sort(([a], [b]) => compareIds(a, b))) {
    const item = { id, source };
    const line: Record<string, unknown> = { id, hash: inputHash(source) };
    for (const kind of KIND_ORDER) {
      if (!kindApplies(kind, id, context.type)) continue;
      const result: unknown = await CAPTURERS[kind](item, oracle, context);
      if (!(result instanceof Fields)) {
        if (result !== undefined) line[kind] = result;
        continue;
      }
      if (result.plain !== undefined) line[kind] = result.plain;
      for (const [setting, value] of result.settings) line[settingField(kind, setting)] = value;
    }
    for (const rule of context.settings ?? []) {
      const setting = rule.of(item);
      if (!setting) continue;
      const under = await rule.oracle(setting, oracle);
      for (const kind of ['parse', 'model'] as const)
        if (kindApplies(kind, id, context.type))
          line[settingField(kind, setting)] = await CAPTURERS[kind](item, under, context);
    }
    lines.push(line as CaptureLine);
  }
  return lines;
}
