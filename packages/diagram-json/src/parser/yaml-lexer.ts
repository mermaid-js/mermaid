/**
 * YAML diagram lexer (`grammar/yaml.ebnf`, #1633): lexes the header and pre-body statements via
 * {@link JsonLexer} / {@link scanYamlStatementLines}, then lexes the YAML body (`yamlBody`,
 * `yamlValue`, `yamlFlow`) using the exact same rules as `grammar/yaml.ebnf` so semantic tokens
 * and the generated TextMate, Monarch and Lezer highlighters agree.
 */
import {
  codePointEnd,
  COLON,
  CR,
  HASH,
  isBlank,
  Kind,
  LBRACE,
  LF,
  newlineAt,
  scanWhile,
  SPACE,
  TAB,
  TokenWriter,
} from '@mermaid-js/core/parser-kit';
import type { Probe, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { JsonLexer, scanToLineEnd, scanYamlStatementLines } from './lexer.ts';
import { YamlKind } from './tokens.ts';

type YamlMode = 'yamlBody' | 'yamlValue' | 'yamlFlow';

interface YamlMatch {
  readonly kind?: number;
  readonly end: number;
  readonly push?: YamlMode;
  readonly pop?: true;
  readonly trimLead?: true;
}

type YamlMatcher = (src: string, i: number, bol: boolean) => YamlMatch | undefined;

const RE_NUM =
  '(?:[-+]?(?:0x[0-9a-fA-F]+|0o[0-7]+|0b[01]+|(?:[0-9]+\\.[0-9]*|\\.[0-9]+)(?:[eE][-+]?[0-9]+)?|(?:0|[1-9][0-9]*)(?:[eE][-+]?[0-9]+)?|\\.(?:inf|Inf|INF))|\\.(?:nan|NaN|NAN))';
const BODY_STOP = '(?=[\\t ]+#|[\\t ]*(?:[\\r\\n]|$))';
const FLOW_STOP = '(?=[\\t ]+#|[\\t ]*(?:[,\\]}]|[\\r\\n]|$))';
const RE_STRING = /"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\r\n]|'')*'/y;
const RE_ANCHOR = /&[^\t \r\n,[\]{}]+/y;
const RE_ALIAS = /\*[^\t \r\n,[\]{}]+/y;
const RE_SPACES = /[\t ]+/y;
const RE_NEWLINE = /\r\n|\n|\r/y;
const RE_COMMENT_BOL = /[\t ]*#[^\r\n]*/y;
const RE_COMMENT_INLINE = /[\t ]+#[^\r\n]*/y;
const RE_DOC_MARKER = /[\t ]*(?:---|\.\.\.)(?=[\t \r\n]|$)/y;
const RE_BLOCK_HEADER = /[|>][-+0-9]*(?=[\t ]+#|[\t ]*(?:[\r\n]|$))/y;
const RE_HEADER = /yaml(?:-beta)?(?![\w-])/y;
const RE_TRUE_BODY = new RegExp(`(?:true|True|TRUE)${BODY_STOP}`, 'y');
const RE_FALSE_BODY = new RegExp(`(?:false|False|FALSE)${BODY_STOP}`, 'y');
const RE_NULL_BODY = new RegExp(`(?:null|Null|NULL|~)${BODY_STOP}`, 'y');
const RE_NUM_BODY = new RegExp(`${RE_NUM}${BODY_STOP}`, 'y');
const RE_TRUE_FLOW = new RegExp(`(?:true|True|TRUE)${FLOW_STOP}`, 'y');
const RE_FALSE_FLOW = new RegExp(`(?:false|False|FALSE)${FLOW_STOP}`, 'y');
const RE_NULL_FLOW = new RegExp(`(?:null|Null|NULL|~)${FLOW_STOP}`, 'y');
const RE_NUM_FLOW = new RegExp(`${RE_NUM}${FLOW_STOP}`, 'y');

const FORBIDDEN_START = new Set([
  '#',
  ':',
  ',',
  "'",
  '"',
  '[',
  ']',
  '{',
  '}',
  '&',
  '*',
  '!',
  '|',
  '>',
  '?',
  '%',
  '@',
  '`',
]);

const COMMA = 0x2c;
const LBRACKET = 0x5b;
const RBRACKET = 0x5d;
const RBRACE = 0x7d;

const isGap = (c: number): boolean => isBlank(c) || c === LF || c === CR;
const isFlowDelimiter = (c: number): boolean =>
  c === COMMA || c === LBRACKET || c === RBRACKET || c === LBRACE || c === RBRACE;
const isStop = (src: string, pos: number, flow: boolean): boolean =>
  pos >= src.length || isGap(src.charCodeAt(pos)) || (flow && isFlowDelimiter(src.charCodeAt(pos)));

function canStartPlain(src: string, i: number, flow: boolean, allowColon: boolean): boolean {
  const ch = src[i];
  if (!ch || isGap(src.charCodeAt(i))) return false;
  if (ch === '-') return !isStop(src, i + 1, flow);
  if (ch === ':') return allowColon && !isStop(src, i + 1, flow);
  return !FORBIDDEN_START.has(ch);
}

function keyColonMatch(src: string, j: number, flow: boolean, last: number): number | undefined {
  if (flow || j + 1 === src.length || isGap(src.charCodeAt(j + 1))) return last;
  return undefined;
}

const isLineOrFlowBreak = (c: number, flow: boolean): boolean =>
  c === LF || c === CR || (flow && isFlowDelimiter(c));

function keyBlankEnd(src: string, j: number): number {
  const next = scanWhile(src, j, isBlank);
  return src.charCodeAt(next) === HASH ? -1 : next;
}

function matchYamlKey(src: string, i: number, flow: boolean): number {
  if (!canStartPlain(src, i, flow, false)) return -1;
  let j = i + 1;
  let last = j;
  while (j < src.length && !isLineOrFlowBreak(src.charCodeAt(j), flow)) {
    const c = src.charCodeAt(j);
    if (c === COLON && keyColonMatch(src, j, flow, last) !== undefined) return last;
    if (isBlank(c)) {
      j = keyBlankEnd(src, j);
      if (j < 0) return -1;
    } else {
      j++;
      last = j;
    }
  }
  return -1;
}

function plainStopsAtBlank(src: string, j: number, flow: boolean): number {
  const k = scanWhile(src, j, isBlank);
  const nc = src.charCodeAt(k);
  if (k >= src.length || nc === LF || nc === CR || nc === HASH) return -1;
  return flow && isFlowDelimiter(nc) ? -1 : k;
}

function isPlainBreak(src: string, j: number, flow: boolean): boolean {
  const c = src.charCodeAt(j);
  if (c === LF || c === CR) return true;
  if (!flow) return false;
  return isFlowDelimiter(c) || (c === COLON && isStop(src, j + 1, true));
}

function matchPlainScalar(src: string, i: number, flow: boolean): number {
  if (!canStartPlain(src, i, flow, true)) return -1;
  let j = i + 1;
  let last = j;
  while (j < src.length && !isPlainBreak(src, j, flow)) {
    if (!isBlank(src.charCodeAt(j))) {
      j++;
      last = j;
      continue;
    }
    const k = plainStopsAtBlank(src, j, flow);
    if (k < 0) break;
    j = k;
  }
  return last;
}

function reMatcher(
  re: RegExp,
  kind?: number,
  extra?: Omit<YamlMatch, 'kind' | 'end'> & { readonly bolOnly?: true }
): YamlMatcher {
  const { bolOnly, ...rest } = extra ?? {};
  return (src, i, bol) => {
    if (bolOnly && !bol) return undefined;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) return undefined;
    return { end: i + m[0].length, ...(kind !== undefined ? { kind } : {}), ...rest };
  };
}

const charMatcher = (
  ch: string,
  kind: number,
  extra?: Omit<YamlMatch, 'kind' | 'end'>
): YamlMatcher => {
  return (src, i) => (src[i] === ch ? { kind, end: i + 1, ...extra } : undefined);
};

const keyMatcher =
  (flow: boolean): YamlMatcher =>
  (src, i) => {
    const end = matchYamlKey(src, i, flow);
    return end > i ? { kind: YamlKind.YamlKey, end } : undefined;
  };

const plainMatcher =
  (flow: boolean): YamlMatcher =>
  (src, i) => {
    const end = matchPlainScalar(src, i, flow);
    return end > i ? { kind: YamlKind.PlainScalar, end } : undefined;
  };

const matchFlowOpenBrace = charMatcher('{', YamlKind.LBrace, { push: 'yamlFlow' });
const matchFlowOpenBracket = charMatcher('[', YamlKind.LBracket, { push: 'yamlFlow' });
const matchCommentBol = reMatcher(RE_COMMENT_BOL, YamlKind.YamlComment, {
  bolOnly: true,
  trimLead: true,
});
const matchCommentInline = reMatcher(RE_COMMENT_INLINE, YamlKind.YamlComment, { trimLead: true });
const matchSpaces = reMatcher(RE_SPACES);
const matchNewlineStay = reMatcher(RE_NEWLINE, Kind.Newline);
const matchString = reMatcher(RE_STRING, YamlKind.String);
const matchAnchor = reMatcher(RE_ANCHOR, YamlKind.Anchor);
const matchAlias = reMatcher(RE_ALIAS, YamlKind.Alias);
const matchBlockHeader = reMatcher(RE_BLOCK_HEADER, YamlKind.BlockHeader);

const SCALAR_BODY_MATCHERS: readonly YamlMatcher[] = [
  reMatcher(RE_TRUE_BODY, YamlKind.True),
  reMatcher(RE_FALSE_BODY, YamlKind.False),
  reMatcher(RE_NULL_BODY, YamlKind.Null),
  reMatcher(RE_NUM_BODY, YamlKind.Number),
  plainMatcher(false),
];

const SCALAR_FLOW_MATCHERS: readonly YamlMatcher[] = [
  reMatcher(RE_TRUE_FLOW, YamlKind.True),
  reMatcher(RE_FALSE_FLOW, YamlKind.False),
  reMatcher(RE_NULL_FLOW, YamlKind.Null),
  reMatcher(RE_NUM_FLOW, YamlKind.Number),
  plainMatcher(true),
];

const MODE_MATCHERS: Readonly<Record<YamlMode, readonly YamlMatcher[]>> = {
  yamlBody: [
    reMatcher(RE_DOC_MARKER, YamlKind.DocMarker, { bolOnly: true, trimLead: true }),
    matchCommentBol,
    matchCommentInline,
    matchSpaces,
    matchNewlineStay,
    matchFlowOpenBrace,
    matchFlowOpenBracket,
    (src, i) =>
      src[i] === '-' && isStop(src, i + 1, false)
        ? { kind: YamlKind.SeqDash, end: i + 1 }
        : undefined,
    matchString,
    (src, i) =>
      src[i] === ':' && isStop(src, i + 1, false)
        ? { kind: YamlKind.Colon, end: i + 1, push: 'yamlValue' }
        : undefined,
    keyMatcher(false),
    matchBlockHeader,
    matchAnchor,
    matchAlias,
    ...SCALAR_BODY_MATCHERS,
  ],
  yamlValue: [
    matchCommentInline,
    matchSpaces,
    reMatcher(RE_NEWLINE, Kind.Newline, { pop: true }),
    matchFlowOpenBrace,
    matchFlowOpenBracket,
    matchBlockHeader,
    matchAnchor,
    matchAlias,
    matchString,
    ...SCALAR_BODY_MATCHERS,
  ],
  yamlFlow: [
    matchCommentBol,
    matchCommentInline,
    matchSpaces,
    matchNewlineStay,
    matchFlowOpenBrace,
    charMatcher('}', YamlKind.RBrace, { pop: true }),
    matchFlowOpenBracket,
    charMatcher(']', YamlKind.RBracket, { pop: true }),
    charMatcher(',', YamlKind.Comma),
    charMatcher(':', YamlKind.Colon),
    matchAnchor,
    matchAlias,
    matchString,
    keyMatcher(true),
    ...SCALAR_FLOW_MATCHERS,
  ],
};

function leadingBlanks(s: string): number {
  let n = 0;
  while (n < s.length && isBlank(s.charCodeAt(n))) n++;
  return n;
}

function atLineStart(src: string, pos: number): boolean {
  let k = pos - 1;
  while (k >= 0 && (src.charCodeAt(k) === SPACE || src.charCodeAt(k) === TAB)) k--;
  const c = k >= 0 ? src.charCodeAt(k) : -1;
  return c < 0 || c === LF || c === CR;
}

function runMatchers(
  src: string,
  i: number,
  matchers: readonly YamlMatcher[]
): YamlMatch | undefined {
  const bol = atLineStart(src, i);
  for (const m of matchers) {
    const hit = m(src, i, bol);
    if (hit) return hit;
  }
  return undefined;
}

function scanPreambleTrivia(
  src: string,
  i: number,
  dirEnd: ReadonlyMap<number, number>,
  w: TokenWriter,
  probe?: Probe
): number | undefined {
  const c = src.charCodeAt(i);
  if (isBlank(c)) {
    const end = scanWhile(src, i, isBlank);
    probe?.lexed(i, end, 'INITIAL');
    return end;
  }
  const nl = newlineAt(src, i);
  if (nl > 0) {
    w.push(Kind.Newline, i, i + nl);
    probe?.lexed(i, i + nl, 'INITIAL');
    return i + nl;
  }
  if (!src.startsWith('%%', i)) return undefined;
  const d = dirEnd.get(i);
  const end = d ?? scanWhile(src, i, (ch) => ch !== LF && ch !== CR);
  w.push(d !== undefined ? Kind.Directive : Kind.Comment, i, end);
  probe?.lexed(i, end, 'INITIAL');
  return end;
}

function scanPreambleToHeader(
  src: string,
  from: number,
  directives: readonly Range[],
  w: TokenWriter,
  probe?: Probe,
  fallbackHeader?: { readonly range: Range }
): number {
  const dirEnd = new Map(directives.map((d) => [d.start, d.end]));
  const stmtLexer = new JsonLexer(src, directives, true);
  let i = from;
  while (i < src.length) {
    const skipped = scanPreambleTrivia(src, i, dirEnd, w, probe);
    if (skipped !== undefined) {
      i = skipped;
      continue;
    }
    RE_HEADER.lastIndex = i;
    const m = RE_HEADER.exec(src);
    if (m) {
      const end = i + m[0].length;
      w.push(YamlKind.Header, i, end);
      probe?.lexed(i, end, 'INITIAL');
      return scanToLineEnd(src, end, stmtLexer, w, probe);
    }
    if (fallbackHeader && i === fallbackHeader.range.start) {
      w.push(YamlKind.Header, fallbackHeader.range.start, fallbackHeader.range.end);
      probe?.lexed(fallbackHeader.range.start, fallbackHeader.range.end, 'INITIAL');
      return scanToLineEnd(src, fallbackHeader.range.end, stmtLexer, w, probe);
    }
    const end = codePointEnd(src, i);
    w.push(Kind.Error, i, end);
    probe?.lexed(i, end, 'INITIAL');
    i = end;
  }
  return i;
}

function probeModeFor(
  rule: YamlMatch,
  i: number,
  atBodyStart: boolean,
  mode: YamlMode,
  plainWordEnd: number
): string {
  if (rule.kind === YamlKind.String) return 'string';
  if (rule.kind === YamlKind.YamlComment) return 'comment';
  if (
    mode === 'yamlBody' &&
    ((atBodyStart && rule.kind === YamlKind.PlainScalar) ||
      (i === plainWordEnd && rule.kind === Kind.Newline))
  ) {
    return 'statements';
  }
  return mode;
}

interface BodyLexState {
  readonly src: string;
  readonly stack: YamlMode[];
  readonly w: TokenWriter;
  readonly probe: Probe | undefined;
}

function updateModeStack(stack: YamlMode[], hit: YamlMatch): void {
  if (hit.pop && stack.length > 1) stack.pop();
  if (hit.push) stack.push(hit.push);
}

function stepYamlBody(
  st: BodyLexState,
  i: number,
  atBodyStart: boolean,
  plainWordEnd: number
): { readonly next: number; readonly atBodyStart: boolean; readonly plainWordEnd: number } {
  const { src, stack, w, probe } = st;
  const mode = stack[stack.length - 1]!;
  const hit = runMatchers(src, i, MODE_MATCHERS[mode]);
  if (!hit) {
    const end = codePointEnd(src, i);
    w.push(Kind.Error, i, end);
    probe?.lexed(i, end, mode);
    return { next: end, atBodyStart: false, plainWordEnd: -1 };
  }
  const { end } = hit;
  const lead = hit.trimLead ? leadingBlanks(src.slice(i, end)) : 0;
  if (hit.kind !== undefined) w.push(hit.kind, i + lead, end);
  probe?.lexed(i, end, probeModeFor(hit, i, atBodyStart, mode, plainWordEnd));
  updateModeStack(stack, hit);
  const atLeadingPlain = atBodyStart && mode === 'yamlBody' && hit.kind === YamlKind.PlainScalar;
  return {
    next: end,
    atBodyStart: atBodyStart && hit.kind === undefined,
    plainWordEnd: atLeadingPlain ? end : -1,
  };
}

function lexYamlBody(
  src: string,
  bodyStart: number,
  w: TokenWriter,
  probe?: Probe
): YamlMode | 'statements' {
  const stack: YamlMode[] = ['yamlBody'];
  const st: BodyLexState = { src, stack, w, probe };
  let i = bodyStart;
  let atBodyStart = true;
  let plainWordEnd = -1;
  while (i < src.length) {
    const step = stepYamlBody(st, i, atBodyStart, plainWordEnd);
    i = step.next;
    atBodyStart = step.atBodyStart;
    plainWordEnd = step.plainWordEnd;
  }
  return i === bodyStart || plainWordEnd === src.length ? 'statements' : stack[stack.length - 1]!;
}

/** Full token stream and `bodyStart` of a YAML diagram (from `from`, after front matter). */
export interface FullYamlLexResult {
  readonly tokens: TokenStream;
  readonly bodyStart: number;
}

/**
 * Lex a YAML diagram from `from` (after front matter): header, pre-body statements, and the
 * YAML body up to EOF.
 */
export function lexYaml(
  src: string,
  from: number,
  directives: readonly Range[],
  probe?: Probe,
  fallbackHeader?: { readonly range: Range }
): FullYamlLexResult {
  const w = new TokenWriter();
  const afterHeader = scanPreambleToHeader(src, from, directives, w, probe, fallbackHeader);
  const stmtLexer = new JsonLexer(src, directives, true);
  const bodyStart = scanYamlStatementLines(src, afterHeader, stmtLexer, w, probe);
  const finalMode = lexYamlBody(src, bodyStart, w, probe);
  probe?.lexed(src.length, src.length, afterHeader >= src.length ? 'INITIAL' : finalMode);
  return { tokens: w.finish(src), bodyStart };
}
