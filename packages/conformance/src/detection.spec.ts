/**
 * #469: first-party detection against v12's `detectType`, for every row of the detector
 * table (`tools/gen-config/src/registry.ts`, `V12_DETECTORS`). v12 ran its detectors on the text
 * after front matter with directives removed by its `directiveRegex` and each `%%` comment cut
 * together with its line break (`stripAnyComments`, which leaves a `%%` with no line break after
 * it). v13 tests each row's pattern on the raw body first, then on the body with directives
 * removed as core's preprocess reads them and each comment cut, a `%%` on the last line kept
 * (`detectText` in `packages/core/src/preprocess/detect-text.ts`, shared by the registry and the language service). For each type's header `H`, the cases are
 * a comment right after it with and without a line break, a directive after it, a directive
 * inside the keyword, and the detector order when one row matches only the cleaned text and a
 * later one the raw text; then seeded mixes of every header with comment and directive pieces.
 * The language service must detect what mermaid detects, for the same cases and mixes.
 * v13 must give v12's type, or reject where v12 rejects, except the listed divergences and, in
 * the mixes, three kinds:
 * - an unclosed `%%{` is an UNCLOSED_DIRECTIVE error in core's preprocess, every type (the
 *   parity gates exclude it), where v12's regex took the rest of the line;
 * - a type matched on the raw body, which starts after leading directives read to their `}%%`,
 *   tried first as the registry always did;
 * - {@link DIRECTIVE_CUT}: v12's directive regex removed another span than core's preprocess (it
 *   stopped at a lone CR, U+2028, U+2029, or after a one-line directive's first value word).
 *
 * v12's answers come from the checked-in capture (D863, #1618): the cases are in
 * `detection-cases.ts`, and `pnpm capture:v12` captures each, so this spec loads no v12.
 */
import { readFileSync } from 'node:fs';
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import { createLanguageService } from '@mermaid-js/language-service';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { caseReader } from './capture/cases.ts';
import {
  AGENTFLOW_KEYWORD,
  BODY,
  cases,
  DETECTION,
  detectionCase,
  DIRECTIVE_SPLITS,
  FRAGMENTS,
  HEADERS,
  keywordCase,
  NO_V12_ORACLE,
  ORDER,
  TAILS,
  V12_MIXES,
  v12Mixes,
} from './detection-cases.ts';

/** v12's `detectType` of a case, from the capture (D863, #1618): the type, or `rejected`. */
const read = caseReader(DETECTION, 'detect');
const v12 = (row: string, text: string): string => read(detectionCase(row, text)) ?? 'rejected';
const v13 = createMermaid();
const service = createLanguageService();
/** The type the language service detects, as `outcome` writes mermaid's. */
const serviceType = (text: string): string =>
  service.update('file:///d.mmd', text).type ?? 'rejected';

const TABLE = readFileSync(
  new URL('../../../tools/gen-config/src/registry.ts', import.meta.url),
  'utf8'
);
/** The types of `V12_DETECTORS`, in order. */
const ROWS = [...TABLE.matchAll(/^ {2}\['([\w-]+)', '/gm)].map((m) => m[1]!);

const DIRECTIVE_CUT =
  'v12’s directive cut before detection is not reproduced in core (size, R-PERF-8): core removes the directive to its `}%%`';

/** Case name → why v13 detects otherwise than v12. */
const DIVERGENCES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(DIRECTIVE_SPLITS.map(([n]) => [`directive: ${n}`, DIRECTIVE_CUT])),
  // `agentflow-beta%% c`: 12.4.0's detector, `/^\s*agentflow(?:-beta)?(?=\s|;|$)/`, wants a blank,
  // a `;` or the end after the header, where 12.2.0's `\b` took the `%`. v13 still has 12.2.0's
  // rule; mermaid-js/mermaid-v13#1640 ports 12.4.0's and removes this entry.
  'agentflow: comment, no line break':
    'v12 12.4.0 rejects a header followed by `%`; v13 detects agentflow until mermaid-js/mermaid-v13#1640',
};

/**
 * The agentflow keyword cases (`AGENTFLOW_KEYWORD`) where v13 detects otherwise than v12: v12
 * 12.4.0 took the bare `agentflow` header (mermaid-js/mermaid#8834) and v13 knows only
 * `agentflow-beta`. mermaid-js/mermaid-v13#1640 ports the keyword and empties this list.
 */
const KEYWORD_DIVERGENCES: Readonly<Record<string, string>> = {
  'the bare keyword': 'v12 agentflow, v13 rejected',
  'the bare keyword with no direction': 'v12 agentflow, v13 rejected',
  'the bare keyword after leading whitespace': 'v12 agentflow, v13 rejected',
};

/** Each row's pattern, as the table writes it (`[type, source, flags]`). */
const PATTERNS: Readonly<Record<string, RegExp>> = Object.fromEntries(
  [...TABLE.matchAll(/^ {2}\['([\w-]+)', '((?:[^'\\]|\\.)*)', '(\w*)'\]/gm)].map((m) => [
    m[1]!,
    new RegExp(m[2]!.replaceAll('\\\\', '\\'), m[3]),
  ])
);

/**
 * Whether v13's `type` came from the raw body: the text from the diagram's start after core's
 * preprocess (front matter, and leading directives and comments, read as core reads them for
 * every type). The registry tries it first, as it always did.
 */
function fromRawBody(type: string, text: string): boolean {
  const body = text.slice(diagramStart(text, preprocess(text)));
  return PATTERNS[type]?.test(body) ?? false;
}

/**
 * v12's `directiveRegex` removal, test-only, as a linear scanner (the regex's nested quantifier
 * backtracks): `%%{`, blanks, a word (and a `:` after it, blanks allowed), blanks, then either a
 * word or everything up to `}%%` or a character `.` does not match (a lone CR, U+2028, U+2029),
 * then blanks and the `}%%` if it is there; `%%{` with no word after it is no match.
 */
function v12StripDirectives(text: string): string {
  const run = (from: number, set: RegExp): number => {
    let i = from;
    while (i < text.length && set.test(text[i]!)) i++;
    return i;
  };
  const blanks = (from: number): number => run(from, /\s/);
  const word = (from: number): number => run(from, /\w/);
  const close = (at: number): number => (text.startsWith('}%%', at) ? at + 3 : at);
  let out = '';
  let kept = 0;
  let from = 0;
  for (let p = text.indexOf('%%{', from); p !== -1; p = text.indexOf('%%{', from)) {
    const name = blanks(p + 3);
    let at = word(name);
    if (at === name) {
      from = p + 1;
      continue;
    }
    const colon = blanks(at);
    if (text[colon] === ':') at = colon + 1;
    at = blanks(at);
    const value = word(at);
    if (value > at) at = close(blanks(value));
    else {
      while (at < text.length && !text.startsWith('}%%', at)) {
        const c = text[at];
        if (c === '\r' && text[at + 1] === '\n') at += 2;
        else if (c === '\r' || c === '\u2028' || c === '\u2029') break;
        else at++;
      }
      at = close(blanks(at));
    }
    out += text.slice(kept, p);
    kept = at;
    from = at;
  }
  return out + text.slice(kept);
}

/** Whether v12's directive regex removed another span of `text` than core's preprocess. */
function directiveCutDiffers(text: string): boolean {
  let core = '';
  let at = 0;
  for (const { range } of preprocess(text).directives) {
    core += text.slice(at, Math.max(at, range.start));
    at = Math.max(at, range.end);
  }
  return core + text.slice(at) !== v12StripDirectives(text);
}

const outcome = (detect: (t: string) => string, text: string): string => {
  try {
    return detect(text);
  } catch (e) {
    const codes = (e as { diagnostics?: { code: string }[] }).diagnostics?.map((d) => d.code);
    return codes?.includes('UNCLOSED_DIRECTIVE') ? 'unclosed directive' : 'rejected';
  }
};

describe('first-party detection against v12 detectType (#469)', () => {
  it('covers every row of the detector table, each header detected alone by v12', () => {
    expect(ROWS.length).toBeGreaterThan(30);
    expect(Object.keys(HEADERS)).toEqual(ROWS);
    for (const [type, h] of Object.entries(HEADERS)) {
      if (NO_V12_ORACLE.has(type)) {
        expect(v12(type, h + BODY), h).toBe('rejected');
        expect(v13.detectType(h + BODY), h).toBe(type);
      } else expect(v12(type, h + BODY), h).toBe(type);
    }
  });

  it('gives v12’s type, or rejects where v12 rejects, except the listed divergences', () => {
    const all = [
      ...ROWS.filter((type) => !NO_V12_ORACLE.has(type)).flatMap((type) =>
        cases(HEADERS[type]!).map(([n, t]) => [`${type}: ${n}`, t, type] as const)
      ),
      ...ORDER.map(([n, t, row]) => [`order: ${n}`, t, row] as const),
      ...DIRECTIVE_SPLITS.map(([n, t, row]) => [`directive: ${n}`, t, row] as const),
    ];
    const found: Record<string, string> = {};
    for (const [name, text, row] of all) {
      const old = v12(row, text);
      const now = outcome((t) => v13.detectType(t), text);
      if (old !== now) found[name] = `v12 ${old}, v13 ${now}`;
    }
    expect(Object.keys(found).sort()).toEqual(Object.keys(DIVERGENCES).sort());
    for (const [n] of DIRECTIVE_SPLITS)
      expect(found[`directive: ${n}`], n).toMatch(/^v12 rejected, v13 /);
  });

  it('reads the agentflow keyword cases as v12 does, except where #1640 is still to port', () => {
    const found: Record<string, string> = {};
    for (const [name, text, expected] of AGENTFLOW_KEYWORD) {
      const old = read(keywordCase(text, expected)) ?? 'rejected';
      // The capture answers as v12's own `afDetector.spec.ts` expects.
      expect(old, name).toBe(expected ?? 'rejected');
      const now = outcome((t) => v13.detectType(t), text);
      if (old !== now) found[name] = `v12 ${old}, v13 ${now}`;
    }
    expect(found).toEqual(KEYWORD_DIVERGENCES);
  });

  it('agrees over seeded mixes of headers, comments and directives', () => {
    const mixes = v12Mixes();
    expect(mixes).toHaveLength(V12_MIXES);
    expect(V12_MIXES).toBe(3000);
    const found: string[] = [];
    let rejected = 0;
    let unclosed = 0;
    let raw = 0;
    let cutOtherwise = 0;
    for (const { row, text } of mixes) {
      const old = v12(row, text);
      const now = outcome((t) => v13.detectType(t), text);
      if (old === 'rejected') rejected++;
      // Core's directive reading, every type (as the parity gates exclude it): an unclosed
      // `%%{` is an UNCLOSED_DIRECTIVE error, where v12's regex took the rest of the line.
      if (now === 'unclosed directive') unclosed++;
      else if (old !== now && fromRawBody(now, text)) raw++;
      else if (old !== now && directiveCutDiffers(text)) cutOtherwise++;
      else if (old !== now) found.push(`${JSON.stringify(text)}: v12 ${old}, v13 ${now}`);
    }
    expect(rejected).toBeGreaterThan(100);
    expect(unclosed).toBeLessThan(300);
    expect(raw).toBeLessThan(300);
    expect(cutOtherwise).toBeLessThan(400);
    expect(found).toEqual([]);
  });

  it('gives the language service mermaid’s type for every case (one detection rule)', () => {
    const all = [
      ...ROWS.flatMap((type) => cases(HEADERS[type]!)),
      ...ORDER,
      ...DIRECTIVE_SPLITS,
    ].map(([, t]) => t);
    let seed = 470;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const headers = Object.values(HEADERS);
    for (let i = 0; i < 1000; i++) {
      const h = headers[next(headers.length)]!;
      const cut = next(h.length + 1);
      const piece = FRAGMENTS[next(FRAGMENTS.length)]!;
      all.push(h.slice(0, cut) + piece + h.slice(cut) + TAILS[next(TAILS.length)]!);
    }
    const found: string[] = [];
    for (const text of all) {
      const now = outcome((t) => v13.detectType(t), text);
      // The service reads an unclosed `%%{` as core's preprocess does and reports it as a
      // diagnostic; mermaid refuses the text.
      if (now === 'unclosed directive') continue;
      const lsp = serviceType(text);
      if (lsp !== now) found.push(`${JSON.stringify(text)}: mermaid ${now}, service ${lsp}`);
    }
    expect(found).toEqual([]);
  });

  it('detects each type without a v12 oracle through the same comment and directive cases', () => {
    for (const type of NO_V12_ORACLE)
      for (const [name, text] of cases(HEADERS[type]!))
        expect(
          outcome((t) => v13.detectType(t), text),
          `${type}: ${name}`
        ).toBe(type);
  });

  it('never takes plain C4 for c4-beta, or c4-beta for C4 (spec #730)', () => {
    const probes: [text: string, type: string][] = [
      ['c4-beta', 'c4beta'],
      ['c4-beta context\n  person a "A"', 'c4beta'],
      ['  c4-beta container', 'c4beta'],
      ['%% note\nc4-beta dynamic', 'c4beta'],
      ['C4Context\n  Person(a, "A")', 'c4'],
      ['C4Container', 'c4'],
      ['C4Dynamic\n  title c4-beta', 'c4'],
      ['C4Context\n  Person(a, "c4-beta")', 'c4'],
      ['c4-beta\n  person a "C4Context"', 'c4beta'],
      ['c4-betas', 'rejected'],
      ['c4-beta-x', 'rejected'],
      ['c4beta', 'rejected'],
      ['c4context', 'rejected'],
    ];
    for (const [text, type] of probes)
      expect(
        outcome((t) => v13.detectType(t), text),
        JSON.stringify(text)
      ).toBe(type);
  });

  it('agrees on the order cases v12’s text decides', () => {
    const [, text, row] = ORDER[0]!;
    expect(outcome((t) => v13.detectType(t), text)).toBe('flowchart-elk');
    expect(v12(row, text)).toBe('flowchart-elk');
  });
});
