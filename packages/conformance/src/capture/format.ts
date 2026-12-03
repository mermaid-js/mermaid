/**
 * The capture of v12's results (D863, #1044): `packages/conformance/captured/v12/<type>.jsonl`,
 * written by `pnpm capture:v12 <type>` and read by the specs instead of a live `mermaid@12`.
 *
 * ## The line format
 *
 * One JSON object per line, one line per corpus item, sorted by `id` (code-unit order), each
 * line ending in `\n`:
 *
 * ```
 * {"id":"e2e/basic.mmd","hash":"sha256:0123456789abcdef","parse":{"accepted":true,"diagramType":"pie"}}
 * {"id":"pie-cases/x","hash":"sha256:…","parse":{"accepted":false,"error":"Parse error on line 2: …"}}
 * ```
 *
 * - `id` and `hash` are the key. `id` is the corpus item's id, `hash` is `inputHash(source)`,
 *   the hash the divergence lists use (`divergences.ts`). A spec that meets an id the file lacks,
 *   or an id whose source hashes otherwise, fails and names the command (`reader.ts`).
 * - Every other field is one **kind** of result: the answer v12 gave for one kind of comparison,
 *   named in {@link CaptureKinds} and filled by one capturer (`CAPTURERS`, `capture.ts`). Fields
 *   are written in {@link KIND_ORDER} after `id` and `hash`, so a recapture changes a line only
 *   where a result changed. A kind's ticket adds its field to {@link CaptureKinds} and
 *   {@link KIND_ORDER}, and its capturer. The kinds planned under #1044:
 *
 *   | Field | Ticket | What it holds |
 *   | --- | --- | --- |
 *   | `parse` | T1 #1607 | accept or reject: `{accepted, diagramType}` or `{accepted, error}` |
 *   | `tokens` | T2 #1608 | the text v12's lexer read and its token stream ({@link CapturedTokens}); `tokens@rules=<decision>` with v12's rules replaced (D621, D431, D432), `tokens@yy=parser` as v12's parser pulled them (venn), `tokens@lexer=<notation>` (railroad), `tokens@input=raw` (a source lexed as given); a repeated stream is a reference ({@link SameTokens}), and one over 1 MB of JSON a digest ({@link HashedTokens}) |
 *   | `grammar` | T3 #1609 | what the grammar specs ask beyond `parse` ({@link CapturedGrammar}); each generated sentence is a line of its own, `id` `sentence/<hash>` (`grammar-capture.ts`) |
 *   | `symbols` | T4 #1610 | what the language-service symbols specs read of v12's DB ({@link CapturedSymbols}), and of the texts their renames derive (`symbols-capture.ts`) |
 *   | `model` | T5 #1611 | the adapter's normalised v12 model (`<type>/v12.ts`), by adapter id ({@link CapturedModel}) |
 *   | `layout` | T9 #1615 | the layout values of the specs that run over a corpus: agentflow edges, eventmodeling geometry, gantt schedule, ishikawa drawing, quadrant and venn data, xychart per config, as each type's `layout-capture.ts` reads them (`layout-capture.ts`); `null` on a corpus line no layout spec reads |
 *   | `detect` | T12 #1618 | v12's `detectType` of a detection case ({@link CapturedDetect}), lines `detection/<hash>` only (`detection-cases.ts`) |
 *   | `preprocess` | T12 #1618 | v12's `parse` of a directive or front-matter case ({@link CapturedPreprocess}), lines `preprocess/<hash>` only (`preprocess-cases.ts`) |
 *   | `labels` | T12 #1618 | the labels of v12's flowchart DB ({@link CapturedLabel}), lines of `e2e/diagrams/flowchart` in flowchart's capture only (`labels-capture.ts`) |
 *
 * - **Settings.** A result that depends on more than the source (a clock, a time zone, a site
 *   config, replaced lexer rules such as `decidedOracle`) is captured once per setting, each in a
 *   field of its own named `<kind>@<name>=<value>;…` with the names sorted ({@link settingField}),
 *   e.g. `layout@now=2026-11-05T12:00;tz=America/Los_Angeles` or `layout@config=horizontal`.
 *   The spec reads it with `capture.getAt(item, kind, setting)`, so a setting nobody captured
 *   fails as stale, naming the field and the command, instead of reading another setting's
 *   result. A setting's fields follow the kind's plain field, in name order.
 * - **Sparse kinds.** A kind its specs read on a few lines only is held by exactly the lines it
 *   applies to ({@link kindApplies}) and left out of the others, so
 *   the capture does not carry a `null` per line for it.
 * - Values are plain JSON. `undefined` is left out, so a kind holds `null` where v12's answer
 *   is "nothing".
 *
 * A source that two corpora share under two ids has a line per id. Every id in a file has one
 * source: the command refuses a corpus that gives one id two sources.
 */
import { createHash } from 'node:crypto';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { inputHash } from '../divergences.ts';

/** v12's verdict on a source: the oracle's `parse` (`oracle.ts`), without the DB. */
export type CapturedParse =
  | { accepted: true; diagramType: string }
  | { accepted: false; error: string };

/** A token as the lexer gates compare it: its terminal or token type name, and its image. */
export type CapturedToken = [name: string, image: string];

/**
 * What v12's lexer for the type did with a source (`tokens`, T2 #1608): `null` when v12 never ran
 * that lexer on it (another type was detected, or preprocessing threw).
 *
 * - `text`: the exact text the lexer read, v12's rewrites applied (CRLF, front matter,
 *   directives, comment lines, `encodeEntities`, the appended `\n`). `null` only when the
 *   diagram parser was reached but its lexer was not (treeView's box pass threw).
 * - `parsed`: what v12's diagram parser received, when it is not `text` (treeView's box pass).
 * - `tokens`: the stream on `text`, as written: a jison stream ends with `LEXICAL_ERROR` at a
 *   lexical error, a Chevrotain stream stops before its first error (`errorAt`).
 * - `clip`, `clipHidden`: the index of the token (or hidden token) whose image ends in the `\n`
 *   v12 appended; the gates that compare with the source take that `\n` off.
 * - `hidden`, `errorAt`: Chevrotain only: the hidden-group tokens (left out when there are
 *   none), and the offset in `text` of the first lexer error.
 */
export type CapturedTokens = {
  text: string | null;
  parsed?: string;
  tokens?: CapturedToken[];
  clip?: number;
  hidden?: CapturedToken[];
  clipHidden?: number;
  errorAt?: number;
} | null;

/**
 * A jison stream too large to keep (its `tokens` value over {@link HASHED_OVER} characters of
 * JSON: the "code units" sources of journey, er and requirement): its digest and length
 * instead. The digest is {@link tokensDigest} of the stream as the type's gate compares it
 * (`compareForm` of its `lexer-capture.ts`; by default the appended `\n` taken off and entity
 * placeholders decoded); `last` is its last token, which journey's gate reads. A gate checks its own stream against it (`lexers.ts`), so a changed token still fails.
 */
export interface HashedTokens {
  digest: string;
  count: number;
  last: CapturedToken | null;
}

/** Above this many characters of JSON a `tokens` value is kept as {@link HashedTokens}. */
export const HASHED_OVER = 1_000_000;

/** The digest of a token stream: sha256 of its JSON. */
export const tokensDigest = (tokens: readonly CapturedToken[]): string =>
  'sha256:' + createHash('sha256').update(JSON.stringify(tokens)).digest('hex');

/**
 * v12's model of a source, by the id of the parity adapter that reads it (`DiagramAdapter.id`,
 * `<type>/v13.ts`): what the adapter's `normaliseV12` (`<type>/v12.ts`) made of v12's DB, parsed
 * with the adapter's `v12ConfigFor` or `v12Config`, before any `bridgeV12`. It holds an entry
 * for each adapter that claims the diagram type v12 detected, so `{}` where v12 rejected the
 * source or no adapter claims its type; `{ error }` where the parse with the adapter's config
 * failed. The model is stored with {@link packModel}, so values JSON cannot hold survive.
 */
export type CapturedModel = Readonly<Record<string, CapturedAdapterModel>>;
export type CapturedAdapterModel = { model: unknown } | { error: string };

/**
 * A normalised model as JSON can hold it: `undefined` in an array, `NaN`, the infinities and
 * `-0` become `{"$v12": "<name>"}`; an object's `undefined` fields are left out, which the
 * runner's `diffPaths` reads alike. Anything but plain objects, arrays and primitives throws:
 * the comparison could not see it.
 */
export function encodeModel(value: unknown, path = ''): unknown {
  if (value === undefined) return { $v12: 'undefined' };
  if (typeof value === 'number') return encodeNumber(value);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((v, i) => encodeModel(v, `${path}[${i}]`));
  return encodeObject(value, path);
}

/** A number as {@link encodeModel} stores it: the four JSON cannot hold are tagged. */
function encodeNumber(value: number): unknown {
  if (Number.isNaN(value)) return { $v12: 'NaN' };
  if (value === Infinity) return { $v12: 'Infinity' };
  if (value === -Infinity) return { $v12: '-Infinity' };
  if (Object.is(value, -0)) return { $v12: '-0' };
  return value;
}

/** A plain object as {@link encodeModel} stores it, without its `undefined` fields. */
function encodeObject(value: unknown, path: string): Record<string, unknown> {
  const proto: unknown = typeof value === 'object' ? Object.getPrototypeOf(value) : undefined;
  if (proto !== Object.prototype && proto !== null)
    throw new Error(`model value at "${path || '(root)'}" is not plain data`);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>))
    if (v !== undefined) out[k] = encodeModel(v, path ? `${path}.${k}` : k);
  return out;
}

const SPECIAL: Readonly<Record<string, unknown>> = {
  undefined,
  NaN,
  Infinity,
  '-Infinity': -Infinity,
  '-0': -0,
};

/** A model whose JSON is longer than this is stored compressed ({@link packModel}). */
export const PACK_ABOVE = 1_000_000;

/**
 * A model as a capture line stores it: {@link encodeModel}'s form, or, where that is longer
 * than {@link PACK_ABOVE} characters of JSON, `{"$v12": "brotli", "data": "<base64>"}`: a
 * few sources (block's `space:100001`, which v12 kept as 100,001 cells) have models of 15 MB,
 * which compress to a hundredth.
 */
export function packModel(model: unknown): unknown {
  const encoded = encodeModel(model);
  const json = JSON.stringify(encoded);
  if (json.length <= PACK_ABOVE) return encoded;
  const data = brotliCompressSync(json, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 },
  }).toString('base64');
  return { $v12: 'brotli', data };
}

/** The model {@link packModel} or {@link encodeModel} stored. */
export function decodeModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeModel);
  if (value === null || typeof value !== 'object') return value;
  const fields = value as Record<string, unknown>;
  const keys = Object.keys(fields);
  if (fields.$v12 === 'brotli' && typeof fields.data === 'string' && keys.length === 2)
    return decodeModel(
      JSON.parse(brotliDecompressSync(Buffer.from(fields.data, 'base64')).toString('utf8'))
    );
  if (keys.length === 1 && keys[0] === '$v12' && typeof fields.$v12 === 'string')
    return SPECIAL[fields.$v12];
  return Object.fromEntries(keys.map((k) => [k, decodeModel(fields[k])]));
}

/**
 * What the grammar specs (`<type>/grammar/differential.spec.ts`, `sentences.spec.ts`) ask v12
 * beyond `parse`, by the name of the type's ask (`<type>/grammar/capture.ts`,
 * `grammar-capture.ts`): v12's parse under replaced lexer rules, of a text derived from the
 * source, or its jison tokens. An answer on the line's own source is stored as it is; one on a
 * derived text is `{of, result}`, `of` the derived text's `inputHash`, so a spec that derives
 * another text fails as stale. A plain parse of the source itself is `parse`, not repeated here.
 * `null` where the type asks nothing more of this source.
 */
export type CapturedGrammar = Readonly<Record<string, unknown>> | null;

/**
 * What a type's language-service symbols specs (`<type>/service-symbols.spec.ts`) read of v12's
 * DB for the source (`model`, the type's `symbolsCapture.read`, `<type>/symbols-capture.ts`),
 * and for each text their renames derive from it (`readBack`, keyed by the text's `inputHash`,
 * null where v12 rejects it). Null where v12 rejects the source, reads it as a type the specs
 * skip, or the type has no symbols spec.
 */
export type CapturedSymbols = {
  diagramType: string;
  model: unknown;
  readBack?: Readonly<Record<string, unknown>>;
} | null;

/** v12's `detectType` of a detection case: the type, or `null` where it detects none. */
export type CapturedDetect = string | null;

/**
 * v12's `mermaid.parse` of a directive or front-matter case (`preprocess.spec.ts`): accepted with
 * the theme its directives and front matter set (left out when they set none), or rejected.
 */
export type CapturedPreprocess = { accepted: true; theme?: string } | { accepted: false };

/** A word of v12's `markdownToLines`: `[content, type]`. */
export type CapturedWord = [content: string, type: 'normal' | 'strong' | 'em'];

/**
 * One label of v12's flowchart DB (`labels.spec.ts`): where it is (`node <id>`, `edge <i>`,
 * `subgraph <i>`), its text as the DB holds it (entity placeholders included), and whether v12
 * read it as markdown. A markdown label has `lines`: v12's `markdownToLines` of the text with its
 * placeholders decoded and its first `<br>` made `<br/>`, as v12's `createText` split it.
 */
export interface CapturedLabel {
  where: string;
  text: string;
  markdown: boolean;
  lines?: CapturedWord[][];
}

/**
 * The layout values a type's layout specs compare (`<type>/layout-capture.ts`,
 * `layout-capture.ts`): plain JSON in the type's own shape, holding only the numbers the specs
 * compare. `null` on a line the layout specs do not read.
 */
export type CapturedLayout = Readonly<Record<string, unknown>> | null;

/**
 * The kinds of result a line can hold, one field each. A ticket under #1044 adds its kind here
 * (see the table above); until then a line has no such field.
 */
export interface CaptureKinds {
  parse: CapturedParse;
  tokens: CapturedTokens | HashedTokens | SameTokens;
  model: CapturedModel;
  grammar: CapturedGrammar;
  symbols: CapturedSymbols;
  detect: CapturedDetect;
  preprocess: CapturedPreprocess;
  /** The labels of v12's flowchart DB; `[]` where v12 rejected the fixture or read no flowchart. */
  labels: CapturedLabel[];
  layout: CapturedLayout;
}

export type CaptureKind = keyof CaptureKinds;

/** The id prefixes of lines that hold a spec's own cases, not corpus items (`cases.ts`). */
const CASE_PREFIXES = ['sentence/', 'detection/', 'preprocess/'];

/**
 * The id of a source a spec asks about by its text, not by an id (`lexers.ts`): `source/` and a
 * hash of its UTF-16 code units. Unlike `inputHash`, which hashes UTF-8 and so reads every lone
 * surrogate as U+FFFD, it tells apart the sources the code-unit gates build.
 */
export const sourceId = (source: string): string =>
  `source/${inputHash(JSON.stringify(source)).slice('sha256:'.length)}`;

/**
 * A `tokens` field whose value is the one an earlier line (in file order) holds in `field`
 * (its own field name when left out): the CRLF and commented copies of a gate source lex to
 * the same stream, so the stream is written once ({@link shareTokens}).
 */
export interface SameTokens {
  same: string;
  field?: string;
}

/** `lines` with each `tokens` field that repeats one written earlier replaced by a reference. */
export function shareTokens(lines: readonly CaptureLine[]): CaptureLine[] {
  const sorted = [...lines].sort((a, b) => compareIds(a.id, b.id));
  const first = new Map<string, SameTokens>();
  return sorted.map((line) => {
    const out: Record<string, unknown> = { ...line };
    for (const [field, value] of Object.entries(line)) {
      if (field !== 'tokens' && !field.startsWith('tokens@')) continue;
      if (value === null) continue;
      const key = JSON.stringify(value);
      const earlier = first.get(key);
      if (!earlier) {
        first.set(key, { same: line.id, ...(field !== 'tokens' && { field }) });
        continue;
      }
      const ref: SameTokens = { same: earlier.same };
      const at = earlier.field ?? 'tokens';
      if (at !== field) ref.field = at;
      out[field] = ref;
    }
    return out as CaptureLine;
  });
}

/**
 * Whether a line with id `id` of `type`'s capture holds `kind`:
 * - `symbols`, `model` and `tokens` are left out of the lines of a spec's own cases: generated
 *   grammar sentences (ids `sentence/<hash>`, T3 #1609) and the detection and preprocess cases
 *   (T12 #1618), which no symbols, model or lexer spec reads, so the files do not grow by a
 *   field per case;
 * - the sparse kinds of T12 #1618 are held by the lines their spec reads only: `detect` by
 *   `detection/<hash>`, `preprocess` by `preprocess/<hash>`, `labels` by flowchart's lines of
 *   `e2e/diagrams/flowchart` (`labels-capture.ts`);
 * - `layout` (T9 #1615) is left out of the lines of a spec's own cases, as `model` is: no
 *   layout spec reads them.
 *
 * Every other line holds every kind.
 */
export function kindApplies(kind: CaptureKind, id: string, type?: string): boolean {
  switch (kind) {
    case 'symbols':
    case 'model':
    case 'layout':
      return !CASE_PREFIXES.some((prefix) => id.startsWith(prefix));
    case 'detect':
      return id.startsWith('detection/');
    case 'preprocess':
      return id.startsWith('preprocess/');
    case 'labels':
      return type === 'flowchart' && id.startsWith('e2e/diagrams/flowchart/');
    case 'tokens':
      // A lexer gate lexes the type's sources, never a spec's own cases (T2 #1608).
      return !CASE_PREFIXES.some((prefix) => id.startsWith(prefix));
    case 'parse':
    case 'grammar':
      return true;
  }
}

/** The order kinds are written in, after `id` and `hash`. */
export const KIND_ORDER: readonly CaptureKind[] = [
  'parse',
  'grammar',
  'symbols',
  'model',
  'detect',
  'preprocess',
  'labels',
  'layout',
  'tokens',
];

/** What a result was captured under, e.g. `{ now: '2026-11-05T12:00', tz: 'UTC' }`. */
export type Setting = Readonly<Record<string, string>>;

/**
 * `setting`, named by a label for something defined in code (a config variant, replaced lexer
 * rules, a decided oracle), with `def`: a short hash of that definition. A changed definition is
 * then a setting the capture lacks, which fails as stale and names the command (#1621 review,
 * D863). The hash reads values as JSON and a regex by its pattern and flags. A function counts
 * only as being there: its source is not the same under tsx (the capture command) and vitest
 * (the specs), which transform it apart, so a definition lists the regexes and values its
 * functions use.
 */
export function definedSetting(setting: Setting, definition: unknown): Setting {
  const json = JSON.stringify(definition, (_, value: unknown) => {
    if (typeof value === 'function') return 'function';
    if (value instanceof RegExp) return `regexp ${String(value)}`;
    return value;
  });
  const def = createHash('sha256').update(String(json)).digest('hex').slice(0, 8);
  return { ...setting, def };
}

/** The field of `kind` captured under `setting`: `<kind>@<name>=<value>;…`, names sorted. */
export function settingField<K extends CaptureKind>(kind: K, setting: Setting): `${K}@${string}` {
  const entries = Object.entries(setting).sort(([a], [b]) => (a < b ? -1 : 1));
  if (entries.length === 0) throw new Error(`${kind}: an empty setting is the plain field`);
  for (const [name, value] of entries)
    if (!/^[\w.-]+$/.test(name) || /[;=]/.test(value))
      throw new Error(`${kind}: setting ${name}=${value} needs a word name and no ";" or "="`);
  return `${kind}@${entries.map(([name, value]) => `${name}=${value}`).join(';')}`;
}

/** One line of a capture file. */
export type CaptureLine = { id: string; hash: string } & Partial<CaptureKinds> &
  Record<`${CaptureKind}@${string}`, unknown>;

/** Code-unit order of ids, the order of a capture file's lines. */
export const compareIds = (a: string, b: string): number => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/** The lines as file text: sorted by id, keys in format order, a `\n` after each line. */
export function formatCapture(lines: readonly CaptureLine[]): string {
  const sorted = [...lines].sort((a, b) => compareIds(a.id, b.id));
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i]!.id === sorted[i - 1]!.id) throw new Error(`two lines for "${sorted[i]!.id}"`);
  return sorted.map((line) => JSON.stringify(ordered(line)) + '\n').join('');
}

function ordered(line: CaptureLine): Record<string, unknown> {
  const fields = line as Record<string, unknown>;
  const out: Record<string, unknown> = { id: line.id, hash: line.hash };
  for (const kind of KIND_ORDER) {
    if (fields[kind] !== undefined) out[kind] = fields[kind];
    const settings = Object.keys(fields).filter((f) => f.startsWith(`${kind}@`));
    for (const field of settings.sort())
      if (fields[field] !== undefined) out[field] = fields[field];
  }
  const unknown = Object.keys(fields).filter((f) => !(f in out));
  if (unknown.length > 0) throw new Error(`"${line.id}": no kind ${unknown.join(', ')}`);
  return out;
}

/** Whether `line` holds `kind`, plain or under some setting. */
export const holdsKind = (line: CaptureLine, kind: CaptureKind): boolean =>
  Object.keys(line).some((f) => f === kind || f.startsWith(`${kind}@`));

/**
 * The lines of a capture file. Throws, naming `origin` and the line number, on a line that is
 * not an object with a string `id` and `hash`, on an id listed twice, and on lines out of order.
 */
export function parseCapture(text: string, origin: string): CaptureLine[] {
  const lines: CaptureLine[] = [];
  const rows = text.split('\n');
  if (rows.at(-1) === '') rows.pop();
  rows.forEach((row, i) => {
    const where = `${origin}:${i + 1}`;
    let value: unknown;
    try {
      value = JSON.parse(row);
    } catch {
      throw new Error(`${where}: not JSON`);
    }
    const line = value as Partial<CaptureLine> | null;
    if (typeof line !== 'object' || line === null || Array.isArray(line))
      throw new Error(`${where}: not an object`);
    if (typeof line.id !== 'string' || typeof line.hash !== 'string')
      throw new Error(`${where}: "id" and "hash" must be strings`);
    const previous = lines.at(-1)?.id;
    if (previous !== undefined && !(previous < line.id))
      throw new Error(
        `${where}: "${line.id}" is ${previous === line.id ? 'listed twice' : 'out of order'}`
      );
    lines.push(line as CaptureLine);
  });
  return lines;
}
