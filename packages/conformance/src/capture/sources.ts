/**
 * The items a type's capture holds: the union of {@link CAPTURE_SOURCES}, each found from the
 * type's own files, so a port adds no row here.
 *
 * A ticket whose specs compare items no source below yields (generated sentences, before-fence
 * copies, recovery sets) adds a source for them. Every id must keep one source across all of
 * them: `captureItems` refuses an id with two.
 */
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { corpusFromDir, REPO_ROOT, resolveCorpus } from '../corpus.ts';
import { inputHash } from '../divergences.ts';
import { JISON_TYPES } from '../tables.ts';
import { grammarItems } from '../grammar-capture.ts';
import type { GrammarCapture } from '../grammar-capture.ts';
import { layoutItems } from '../layout-capture.ts';
import type { LayoutCapture } from '../layout-capture.ts';
import type { SymbolsCapture } from '../symbols-capture.ts';
import type { ParitySuite } from '../corpus.ts';
import { exportsOnly, typeDirs } from '../type-files.ts';
import type { CorpusItem } from '../types.ts';
import { kindApplies, sourceId } from './format.ts';
import { tokensCaptureOf } from './tokens-sources.ts';
import { DETECTION, detectionCases } from '../detection-cases.ts';
import { PREPROCESS, preprocessCases } from '../preprocess-cases.ts';
import { caseItems } from './cases.ts';
import type { CaptureSettingRule } from './capture.ts';

const SRC = fileURLToPath(new URL('../', import.meta.url));

/** The types with a capture: every folder with a parity suite (`<type>/suite.ts`), by name. */
export const CAPTURE_TYPES: readonly string[] = typeDirs('suite.ts');

/** One source of items, for one type. */
export interface CaptureSource {
  name: string;
  items(type: string): Promise<CorpusItem[]>;
  /**
   * The items are sources a spec asks about by text, not by id (`capture/lexers.ts`): each is
   * captured under its `sourceId` (`format.ts`), unless an earlier source holds the same text.
   */
  byText?: true;
}

const importType = async (type: string, file: string): Promise<Record<string, unknown>> =>
  (await import(pathToFileURL(join(SRC, type, file)).href)) as Record<string, unknown>;

/**
 * What a type's model specs need captured beyond the corpora below, in `src/<type>/model-capture.ts`
 * as `modelCapture` (#1611): the items only they compare (fuzz mutants, hand-written sources,
 * a spec's variants), and the settings some of them read v12 under (a site config, a lexer with
 * decided rules).
 */
export interface ModelCapture {
  items?(): Promise<CorpusItem[]>;
  settings?: readonly CaptureSettingRule[];
}

/** `type`'s `model-capture.ts`, or nothing when it has none. */
export async function modelCapture(type: string): Promise<ModelCapture> {
  if (!typeDirs('model-capture.ts').includes(type)) return {};
  const module = await importType(type, 'model-capture.ts');
  exportsOnly(module, `src/${type}/model-capture.ts`, ['modelCapture']);
  return module.modelCapture as ModelCapture;
}

/**
 * What a type's accept/reject specs compare beyond the corpora below, in
 * `src/<type>/verdict-capture.ts` as `verdictCapture` (#1612): sources whose verdict alone a spec
 * reads, such as the mermaid-ascii goldens' inputs.
 */
export interface VerdictCapture {
  items(): Promise<CorpusItem[]>;
}

/** `type`'s `verdict-capture.ts`, or undefined when it has none. */
async function verdictCapture(type: string): Promise<VerdictCapture | undefined> {
  if (!typeDirs('verdict-capture.ts').includes(type)) return undefined;
  const module = await importType(type, 'verdict-capture.ts');
  exportsOnly(module, `src/${type}/verdict-capture.ts`, ['verdictCapture']);
  return module.verdictCapture as VerdictCapture;
}

/** The file a type describes its grammar specs' v12 side in (`grammar-capture.ts`). */
const GRAMMAR_CAPTURE = 'grammar/capture.ts';

/** `type`'s `grammar/capture.ts` export, or undefined when it has none. */
export async function grammarCaptureOf(type: string): Promise<GrammarCapture | undefined> {
  if (!typeDirs(GRAMMAR_CAPTURE).includes(type)) return undefined;
  const { grammarCapture } = await importType(type, GRAMMAR_CAPTURE);
  if (typeof grammarCapture !== 'object' || grammarCapture === null)
    throw new Error(`src/${type}/${GRAMMAR_CAPTURE} must export grammarCapture`);
  return grammarCapture as GrammarCapture;
}

/** The file a type describes its layout specs' v12 side in (`layout-capture.ts`). */
const LAYOUT_CAPTURE = 'layout-capture.ts';

/** `type`'s `layout-capture.ts` export, or undefined when it has none. */
export async function layoutCaptureOf(type: string): Promise<LayoutCapture | undefined> {
  if (!typeDirs(LAYOUT_CAPTURE).includes(type)) return undefined;
  const { layoutCapture } = await importType(type, LAYOUT_CAPTURE);
  if (typeof layoutCapture !== 'object' || layoutCapture === null)
    throw new Error(`src/${type}/${LAYOUT_CAPTURE} must export layoutCapture`);
  return layoutCapture as LayoutCapture;
}

/** The file a type describes what its symbols specs read of v12 in (`symbols-capture.ts`). */
const SYMBOLS_CAPTURE = 'symbols-capture.ts';

/** `type`'s `symbols-capture.ts` export, or undefined when it has none. */
export async function symbolsCaptureOf(type: string): Promise<SymbolsCapture | undefined> {
  if (!typeDirs(SYMBOLS_CAPTURE).includes(type)) return undefined;
  const { symbolsCapture } = await importType(type, SYMBOLS_CAPTURE);
  if (typeof symbolsCapture !== 'object' || symbolsCapture === null)
    throw new Error(`src/${type}/${SYMBOLS_CAPTURE} must export symbolsCapture`);
  return symbolsCapture as SymbolsCapture;
}

export const CAPTURE_SOURCES: readonly CaptureSource[] = [
  {
    // The main parity run's items (`parity.spec.ts`): the suite's dirs, files and `corpus()`.
    name: 'parity',
    async items(type: string): Promise<CorpusItem[]> {
      const suites = (await importType(type, 'suite.ts')).parity as ParitySuite[];
      const items: CorpusItem[] = [];
      for await (const item of resolveCorpus({}, suites)) items.push(item);
      return items;
    },
  },
  {
    // The lexer gate corpus, `<type>/corpus.ts`'s `…GateCorpus()`, which the lexer, grammar,
    // symbols and recovery specs run over.
    name: 'gate',
    async items(type: string): Promise<CorpusItem[]> {
      if (!typeDirs('corpus.ts').includes(type)) return [];
      const module = await importType(type, 'corpus.ts');
      const gates = Object.keys(module).filter((name) => name.endsWith('GateCorpus'));
      if (gates.length > 1) throw new Error(`src/${type}/corpus.ts: ${gates.join(', ')}: one gate`);
      const gate = gates[0] === undefined ? undefined : module[gates[0]];
      return typeof gate === 'function' ? await (gate as () => Promise<CorpusItem[]>)() : [];
    },
  },
  {
    // What the type's model specs compare besides (`<type>/model-capture.ts`).
    name: 'model',
    async items(type: string): Promise<CorpusItem[]> {
      return (await (await modelCapture(type)).items?.()) ?? [];
    },
  },
  {
    // What the type's accept/reject specs compare besides (`<type>/verdict-capture.ts`).
    name: 'verdict',
    async items(type: string): Promise<CorpusItem[]> {
      return (await (await verdictCapture(type))?.items()) ?? [];
    },
  },
  {
    // The grammar specs' items (`grammar-capture.ts`): the differential's corpus where the
    // others miss some, and the sentences the sentences spec generates, `sentence/<hash>`.
    name: 'grammar',
    async items(type: string): Promise<CorpusItem[]> {
      const capture = await grammarCaptureOf(type);
      return capture ? grammarItems(capture) : [];
    },
  },
  {
    // The items of the layout specs that run over a corpus (`layout-capture.ts`).
    name: 'layout',
    async items(type: string): Promise<CorpusItem[]> {
      const capture = await layoutCaptureOf(type);
      return capture ? layoutItems(capture) : [];
    },
  },
  {
    // The sources the lexer gates lex beyond the gate corpus (T2 #1608): each jison type's e2e
    // folders (`jison/smoke.spec.ts`), and what the type's `lexer-capture.ts` lists.
    name: 'tokens',
    byText: true,
    async items(type: string): Promise<CorpusItem[]> {
      const sources: string[] = [];
      for (const dir of Object.hasOwn(JISON_TYPES, type) ? JISON_TYPES[type]!.e2e : [])
        for await (const item of corpusFromDir(join(REPO_ROOT, 'e2e/diagrams', dir), dir))
          sources.push(item.source);
      const capture = await tokensCaptureOf(type);
      sources.push(...((await capture.sources?.()) ?? []), ...((await capture.raw?.()) ?? []));
      return sources.map((source) => ({ id: sourceId(source), source }));
    },
  },
  {
    // `detection.spec.ts`'s cases, `detection/<hash>`, each with the type it is about.
    name: 'detection',
    items: (type: string) => Promise.resolve(caseItems(DETECTION, detectionCases(), type)),
  },
  {
    // `preprocess.spec.ts`'s directive and front-matter cases, `preprocess/<hash>`.
    name: 'preprocess',
    items: (type: string) => Promise.resolve(caseItems(PREPROCESS, preprocessCases(), type)),
  },
];

/**
 * Every item of `type`'s capture, from every source, in source order. A spec that asks by text
 * finds its line by `inputHash` among the lines that hold `tokens`; where two texts share one
 * (lone surrogates hash as U+FFFD), each also gets a line under its `sourceId`.
 */
export async function captureCorpus(type: string): Promise<CorpusItem[]> {
  if (!CAPTURE_TYPES.includes(type))
    throw new Error(`no capture for "${type}"; the types are ${CAPTURE_TYPES.join(', ')}`);
  const items: CorpusItem[] = [];
  /** The texts of the lines that hold `tokens`, which a spec may ask about by text. */
  const texts = new Set<string>();
  for (const source of CAPTURE_SOURCES)
    for (const { id, source: text } of await source.items(type)) {
      if (source.byText && texts.has(text)) continue;
      if (kindApplies('tokens', id)) texts.add(text);
      items.push({ id, source: text });
    }
  const byHash = new Map<string, Set<string>>();
  for (const text of texts) {
    const hash = inputHash(text);
    byHash.set(hash, (byHash.get(hash) ?? new Set()).add(text));
  }
  const ids = new Set(items.map((item) => item.id));
  for (const shared of byHash.values())
    for (const text of shared.size > 1 ? shared : []) {
      const id = sourceId(text);
      if (!ids.has(id)) items.push({ id, source: text });
      ids.add(id);
    }
  return items;
}
