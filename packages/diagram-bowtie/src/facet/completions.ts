import { Kind, tokenText } from '@mermaid-js/core/parser-kit';
import type {
  CompletionItem,
  DocumentView,
  ProbeResult,
  Range,
  TokenStream,
} from '@mermaid-js/core/parser-kit';
import { bowtieDocs } from '../generated/docs.ts';
import type { BowtieNodeKind } from '../model.ts';
import type { BowtieDocument } from '../parser/ast.ts';
import { KEYWORDS, T } from '../parser/tokens.ts';

const KEYWORD_KINDS = new Set(Object.values(KEYWORDS));
const WORDS: Readonly<Record<string, number>> = {
  ...KEYWORDS,
  title: T.Title,
  'accTitle:': T.AccTitle,
  'accDescr:': T.AccDescr,
  '-->': T.Arrow,
};

const STARTER = `bowtie-beta
hazard H "Hazard"
topEvent TOP "Top event"
threat T "Threat"
consequence C "Consequence"
threatPath T --> TOP
consequencePath TOP --> C
`;

/** Replace the whole identifier when completing from the middle of an existing word. */
function wordRange(probe: ProbeResult, tokens: TokenStream | undefined): Range {
  if (tokens) {
    for (let i = 0; i < tokens.length; i++) {
      if (
        tokens.start[i] === probe.prefix.start &&
        tokens.end[i]! >= probe.offset &&
        (tokens.kind[i] === T.Id || KEYWORD_KINDS.has(tokens.kind[i]!))
      ) {
        return { start: probe.prefix.start, end: tokens.end[i]! };
      }
    }
  }
  return probe.prefix;
}

function referenceKind(
  threatPath: boolean,
  before: number,
  followingArrow: boolean
): BowtieNodeKind {
  if (before === 0) return threatPath ? 'threat' : 'topEvent';
  if (followingArrow) return threatPath ? 'preventiveBarrier' : 'mitigativeBarrier';
  return threatPath ? 'topEvent' : 'consequence';
}

interface PathPosition {
  readonly start: number;
  readonly kind: BowtieNodeKind;
  readonly local: ReadonlySet<string>;
}

interface ReferenceContext {
  readonly kind: BowtieNodeKind;
  readonly local: ReadonlySet<string>;
  readonly usedElsewhere: ReadonlySet<string>;
}

/** Significant token indices on the reference's line, including text after the cursor. */
function lineTokens(text: string, tokens: TokenStream, range: Range): number[] {
  const lineStart =
    Math.max(text.lastIndexOf('\n', range.start - 1), text.lastIndexOf('\r', range.start - 1)) + 1;
  const nextBreak = text.slice(range.end).search(/[\r\n]/);
  const lineEnd = nextBreak < 0 ? text.length : range.end + nextBreak;
  const indices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens.start[i]!;
    const kind = tokens.kind[i]!;
    if (start < lineStart || start >= lineEnd) continue;
    if (kind === Kind.Space || kind === Kind.Comment || kind === Kind.Directive) continue;
    indices.push(i);
  }
  return indices;
}

/** An unfinished path has no AST node yet, so read its position from the retained tokens. */
function pathPosition(
  tokens: TokenStream,
  line: readonly number[],
  range: Range
): PathPosition | undefined {
  const first = line[0];
  if (first === undefined) return undefined;
  const kind = tokens.kind[first];
  if (kind !== T.ThreatPath && kind !== T.ConsequencePath) return undefined;
  const refs = line.filter(
    (i) =>
      tokens.kind[i] === T.Id && (tokens.end[i]! <= range.start || tokens.start[i]! >= range.end)
  );
  const before = refs.filter((i) => tokens.end[i]! <= range.start).length;
  const followingArrow = line.some(
    (i) => tokens.kind[i] === T.Arrow && tokens.start[i]! >= range.end
  );
  return {
    start: tokens.start[first]!,
    kind: referenceKind(kind === T.ThreatPath, before, followingArrow),
    local: new Set(refs.map((i) => tokenText(tokens, i))),
  };
}

function referencesElsewhere(ast: BowtieDocument, pathStart: number): ReadonlySet<string> {
  const usedElsewhere = new Set<string>();
  for (const statement of ast.children) {
    if (statement.type !== 'Path' || statement.range.start === pathStart) continue;
    for (const ref of statement.references) usedElsewhere.add(ref.name);
  }
  return usedElsewhere;
}

function referenceContext(
  doc: DocumentView<BowtieDocument>,
  range: Range
): ReferenceContext | undefined {
  const { tokens, ast } = doc.result;
  if (!tokens) return undefined;
  const position = pathPosition(tokens, lineTokens(doc.text, tokens, range), range);
  if (!position) return undefined;
  return {
    kind: position.kind,
    local: position.local,
    usedElsewhere: referencesElsewhere(ast, position.start),
  };
}

function keywordItems(
  probe: ProbeResult,
  doc: DocumentView<BowtieDocument>,
  prefix: string
): CompletionItem[] {
  const items: CompletionItem[] = [];
  const hasBody = doc.result.ast.children.some(
    (node) => node.type === 'Node' || node.type === 'Path'
  );
  for (const [label, kind] of Object.entries(WORDS)) {
    if (!probe.expected.includes(kind) || !label.startsWith(prefix)) continue;
    const newDiagram = kind === T.Header && !hasBody;
    items.push({
      label,
      kind: kind === T.Arrow ? 'operator' : 'keyword',
      insertText: newDiagram ? STARTER : `${label} `,
      range: KEYWORD_KINDS.has(kind) ? wordRange(probe, doc.result.tokens) : probe.prefix,
      documentation: bowtieDocs[kind] ?? label,
    });
  }
  return items;
}

function referenceItems(
  probe: ProbeResult,
  doc: DocumentView<BowtieDocument>,
  prefix: string
): CompletionItem[] {
  if (!probe.expected.includes(T.Id)) return [];
  const range = wordRange(probe, doc.result.tokens);
  const context = referenceContext(doc, range);
  if (!context) return [];
  const items: CompletionItem[] = [];
  for (const node of doc.result.ast.children) {
    if (
      node.type !== 'Node' ||
      node.kind !== context.kind ||
      !node.name.startsWith(prefix) ||
      context.local.has(node.name) ||
      (node.kind !== 'topEvent' && context.usedElsewhere.has(node.name))
    ) {
      continue;
    }
    items.push({
      label: node.name,
      kind: 'node',
      insertText: node.name,
      range,
    });
  }
  return items;
}

export function bowtieCompletions(
  probe: ProbeResult,
  doc: DocumentView<BowtieDocument>
): CompletionItem[] {
  if (['comment', 'directive', 'frontMatter', 'text'].includes(probe.mode)) return [];
  const prefix = doc.text.slice(probe.prefix.start, probe.prefix.end);
  return [...keywordItems(probe, doc, prefix), ...referenceItems(probe, doc, prefix)];
}
