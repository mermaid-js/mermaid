import { LIMIT_CODES } from '@mermaid-js/core/limits';
import {
  Kind,
  sourceView,
  type AstId,
  type AstNode,
  type Diagnostics,
  type Range,
} from '@mermaid-js/core/parser-kit';
import { preprocess, type PreprocessResult, type YamlMap } from '@mermaid-js/core/preprocess';
import { describe, expect, it } from 'vitest';
import { FLOW_STATE, flowChars, flowKeywords } from './flow-dialect.ts';
import type { FlowKinds } from './flow-kinds.ts';
import { FlowLexer } from './flow-lexer.ts';
import {
  countChar,
  FlowBuilderBase,
  flowLabelType,
  shapeDataLabel,
  unquoteLabel,
  type FlowBuilderOptions,
  type FlowEdgeRecord,
  type FlowVertexRecord,
} from './flow-model.ts';
import { FlowParser } from './flow-parser.ts';
import {
  flowBuilderLimits,
  type FlowLinkInfo,
  type FlowParseOptionsBase,
  type FlowParserBuilder,
  type FlowParserDialect,
  type FlowShapeData,
  type FlowVertexParts,
} from './flow-parser-base.ts';
import { flowTables } from './flow-tables.ts';

const KINDS: FlowKinds = {
  Eof: 100,
  Space: 101,
  Semi: 102,
  Graph: 103,
  Dir: 104,
  NoDir: 105,
  End: 106,
  Style: 107,
  LinkStyle: 108,
  ClassDef: 109,
  Class: 110,
  Click: 111,
  ClickKeyword: 112,
  Href: 113,
  LinkTarget: 114,
  CallbackName: 115,
  CallbackArgs: 116,
  Default: 117,
  Interpolate: 118,
  AccTitle: 119,
  AccTitleValue: 120,
  AccDescr: 121,
  AccDescrValue: 122,
  AccDescrMultilineValue: 123,
  DirectionTB: 124,
  DirectionBT: 125,
  DirectionRL: 126,
  DirectionLR: 127,
  DirectionTD: 128,
  NodeString: 129,
  UnicodeText: 130,
  Num: 131,
  Str: 132,
  MdStr: 133,
  Text: 134,
  EdgeText: 135,
  Link: 136,
  StartLink: 137,
  LinkId: 138,
  ShapeData: 139,
  ShapeDataEnd: 140,
  StyleSeparator: 141,
  Pipe: 142,
  Sep: 143,
  Amp: 144,
  Colon: 145,
  Comma: 146,
  Mult: 147,
  Brkt: 148,
  Minus: 149,
  Up: 150,
  Down: 151,
  TagStart: 152,
  TagEnd: 153,
  SQS: 154,
  SQE: 155,
  PS: 156,
  PE: 157,
  DiamondStart: 158,
  DiamondStop: 159,
  DoubleCircleStart: 160,
  DoubleCircleEnd: 161,
  EllipseStart: 162,
  EllipseEnd: 163,
  StadiumStart: 164,
  StadiumEnd: 165,
  SubroutineStart: 166,
  SubroutineEnd: 167,
  CylinderStart: 168,
  CylinderEnd: 169,
  TrapStart: 170,
  InvTrapStart: 171,
  TrapEnd: 172,
  InvTrapEnd: 173,
  VertexWithPropsStart: 174,
};

const SUBGRAPH = 175;
const KEYWORDS = flowKeywords([
  ['flowchart', KINDS.Graph, 'graph'],
  ['graph', KINDS.Graph, 'graph'],
  ['subgraph', SUBGRAPH, 'blanks'],
  ['end', KINDS.End],
  ['style', KINDS.Style],
  ['linkStyle', KINDS.LinkStyle],
  ['default', KINDS.Default],
  ['interpolate', KINDS.Interpolate],
]);
const LEXER_DIALECT = {
  kinds: KINDS,
  chars: flowChars(false, false, KEYWORDS),
  keywords: KEYWORDS,
  charsPerToken: 4,
  trim: true,
};

const TABLES = flowTables(KINDS, {
  keywords: [SUBGRAPH],
  separators: [],
  names: {
    separator: 'a line break',
    header: '`flowchart`',
    statement: 'a statement',
    data: '`@{…}`',
  },
  hints: { [SUBGRAPH]: 'subgraph id' },
  linkHint: 'use `-->`',
});

const RE_LINK = /^(?:[xo<]?--+[-xo>]?|[xo<]?==+[=xo>]?|[xo<]?-\.+-[xo>]?|~~~+)/;
const RE_START_LINK = /^(?:[xo<]?--+|[xo<]?==+|[xo<]?-\.+)/;

class TestFlowLexer extends FlowLexer {
  protected link(): boolean {
    const s = this.skipWs(this.p);
    const rest = this.text.slice(s);
    const m = RE_LINK.exec(rest);
    if (m && (m[0].length >= 2 || m[0] === '---')) {
      const mEnd = s + m[0].length;
      if (this.text[mEnd] === ' ' && !/[xo>~]$/.test(m[0]) && RE_START_LINK.test(m[0])) {
        const after = this.text.slice(mEnd + 1);
        if (/^[^-\n\r]+--/.test(after)) {
          this.emit(KINDS.StartLink, this.p, mEnd);
          this.pushState(FLOW_STATE.edgeText);
          return true;
        }
      }
      this.emit(KINDS.Link, this.p, this.skipWs(mEnd));
      return true;
    }
    return false;
  }

  protected blankRule(): boolean {
    const e = this.newlineEnd(this.p);
    if (e >= 0) {
      this.emit(Kind.Newline, this.p, e);
      return true;
    }
    let q = this.p;
    while (q < this.text.length && (this.text[q] === ' ' || this.text[q] === '\t')) q++;
    return this.token(KINDS.Space, Math.max(1, q - this.p));
  }

  protected edgeText(): boolean {
    const start = this.p;
    let q = start;
    while (q < this.text.length && this.text[q] !== '\n' && this.text[q] !== '\r') {
      if (RE_LINK.test(this.text.slice(q))) break;
      q++;
    }
    if (q > start) {
      this.emit(KINDS.EdgeText, start, q);
      this.p = q;
      this.popState();
      return true;
    }
    this.popState();
    return false;
  }

  protected labelToken(): boolean | undefined {
    return undefined;
  }

  protected ellipseRun(q: number): number {
    while (q < this.text.length && this.text[q] !== ')' && this.text[q] !== '\n') q++;
    return q;
  }
}

class TestFlowBuilder
  extends FlowBuilderBase<FlowVertexRecord, FlowEdgeRecord, FlowLinkInfo, FlowBuilderOptions>
  implements FlowParserBuilder
{
  readonly warnings: ReturnType<Diagnostics['list']['slice']> = [];
  readonly subgraphs = new Map<string, { classes: string[] }>();

  protected edgeOf(edge: FlowEdgeRecord): FlowEdgeRecord {
    return edge;
  }

  protected container(id: string): { classes: string[] } | undefined {
    return this.subgraphs.get(id);
  }

  protected noEdgeAt(pos: string): string {
    return `No edge at ${pos}`;
  }

  addVertex(id: string, ast: AstId, at: Range, parts?: FlowVertexParts): void {
    const edge = this.edgeNamed(id);
    if (edge && parts?.data) {
      this.edgeData(edge, parts.data, at);
      return;
    }
    const existing = this.vertices.get(id);
    if (!existing) {
      if (this.atNodeLimit(at)) return;
      this.vertices.set(id, { ast, classes: [] });
    }
  }

  testListed(items: readonly (string | readonly string[] | { stmt: 'dir'; value: string })[]) {
    return this.listed(items);
  }
}

function destructLink(end: string, start = ''): FlowLinkInfo {
  const s = `${start}${end}`;
  return {
    type: s.includes('>')
      ? 'arrow_point'
      : s.includes('o')
        ? 'arrow_circle'
        : s.includes('x')
          ? 'arrow_cross'
          : 'arrow_open',
    stroke: s.includes('=')
      ? 'thick'
      : s.includes('.')
        ? 'dotted'
        : s.includes('~')
          ? 'invisible'
          : 'normal',
    length: Math.max(1, countChar('-', s) + countChar('=', s)),
  };
}

interface TestFlowOptions extends FlowParseOptionsBase {
  maxNodes?: number;
  maxEdges?: number;
}

const DIALECT: FlowParserDialect<TestFlowBuilder, TestFlowOptions> = {
  kinds: KINDS,
  tables: TABLES,
  view: (src, pre) => sourceView(src, pre.bodyStart, []),
  lex: (src, from, view, graphKeyword, probe, trim = true) =>
    new TestFlowLexer(src, from, view, graphKeyword, {
      ...LEXER_DIALECT,
      trim,
    }).run(probe),
  builder: (options, diagnostics) =>
    new TestFlowBuilder({
      ...flowBuilderLimits(options),
      error: (code, msg, range) => void diagnostics.error(code, msg, range),
      warn: (code, msg, range) => void diagnostics.warning(code, msg, range),
    }),
  destructLink,
  dataBlanks: true,
};

class TestFlowParser extends FlowParser<
  TestFlowBuilder,
  TestFlowOptions,
  AstNode<string>,
  { id: string }
> {
  private readonly openBlocks: { id: string }[] = [];

  constructor(src: string, pre: PreprocessResult, options: TestFlowOptions = {}) {
    super(src, { ...options, preprocessed: pre }, DIALECT);
  }

  parse() {
    this.header('flowchart');
    this.document();
    this.closeOpenBlocks();
    return this.result(this.db);
  }

  protected shapeData(): FlowShapeData {
    const blk = this.dataBlock();
    const value: YamlMap = {};
    for (const part of blk.built.split(',')) {
      const idx = part.indexOf(':');
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        value[k] = v === 'true' ? true : v === 'false' ? false : v;
      }
    }
    return { value, range: blk.whole };
  }

  protected block(t: number): boolean {
    if (t !== SUBGRAPH) return false;
    this.i++;
    while (this.kind() === KINDS.Space) this.i++;
    const id = this.kind() === KINDS.NodeString ? this.raw(this.i++) : 'sg';
    this.db.subgraphs.set(id, { classes: [] });
    this.openBlocks.push({ id });
    while (this.kind() !== Kind.Newline && this.kind() !== KINDS.Eof) this.i++;
    return true;
  }

  protected closeEnd(): void {
    this.i++;
    if (this.openBlocks.length > 0) this.openBlocks.pop();
    else this.fail([KINDS.NodeString]);
  }

  protected closeOpenBlocks(): void {
    this.openBlocks.length = 0;
  }

  // Expose protected FlowParserBase/FlowParser helpers for targeted edge-case checks
  probeHelpers() {
    return {
      raw: (k: number) => this.raw(k),
      tokStart: (k: number) => this.tokStart(k),
      tokEnd: (k: number) => this.tokEnd(k),
      keywordBefore: (at: number, word: string) => this.keywordBefore(at, word, false),
      lineBreakAfter: (k: number) => this.lineBreakAfter(k),
      found: () => this.found(),
    };
  }
}

function parse(src: string, options: TestFlowOptions = {}) {
  const pre = preprocess(src);
  return new TestFlowParser(src, pre, options).parse();
}

describe('shared FlowLexer, FlowParser, FlowParserBase, and FlowBuilderBase', () => {
  it('parses headers, directions, shapes, labels, chains, fan-out, and shapeData', () => {
    const src = [
      'flowchart LR',
      '  accTitle: My Diagram',
      '  accDescr: Single line description',
      '  accDescr {',
      '    Multi line',
      '    description',
      '  }',
      '  direction TB',
      '  direction BT',
      '  direction RL',
      '  direction LR',
      '  direction TD',
      '  A[Square "quoted" label] --> B(Round label)',
      '  B -.->|pipe text| C{Diamond}',
      '  C ==> D((Circle))',
      '  D ~~~ E(((Double)))',
      '  E o--o F([Stadium])',
      '  F x--x G[[Subroutine]]',
      '  G <--> H[(Cylinder)]',
      '  H --> I[/Trap/]',
      '  I --> J[\\InvTrap\\]',
      '  J --> K[/Parallelogram\\]',
      '  K --> L[\\AltPara/]',
      '  L --> M{{Hexagon}}',
      '  M --> N>"Asymmetric"]',
      '  N --> EL(-Ellipse "quoted" text-)',
      '  EL --> O["`Markdown **bold**`"]',
      '  O -- inline label --> P@{ shape: rect, label: "Data", animate: true }',
      '  P e1@--> Q',
      '  Q & R --> S & T',
      '  e1@{ animate: true, animation: fast, curve: basis, class: cls1 }',
      '  L_A_B_0@{ animate: false, animation: slow }',
      '  A:::cls1 --> B:::cls2',
      '  classDef cls1,cls2 fill:#f9f,color:#111\\,222,stroke:#333;',
      '  class A,B,e1,sg1 cls1',
      '  style A,Z fill:#00f,stroke:#fff',
      '  linkStyle 0,1 stroke:#ff0,stroke-width:2px;',
      '  linkStyle default interpolate basis stroke:#0f0;',
      '  linkStyle 0 interpolate linear;',
      '  linkStyle 999 stroke:#f00;',
      '  click A "https://example.com" "Tooltip" _blank',
      '  click B href "https://example.org" "Tip2" _self',
      '  click C call myFn(1, 2) "Call tip"',
      '  click D myCallback() "Empty call"',
      '  subgraph sg1',
      '    X[Café naïve &amp; 123] --> Y',
      '  end',
    ].join('\n');
    const res = parse(src);
    expect(res.model.vertices.size).toBeGreaterThan(15);
    expect(res.model.edges.length).toBeGreaterThan(15);
    expect(res.model.classes.has('cls1')).toBe(true);
    expect(res.model.links.length).toBe(2);
    expect(res.model.callbacks.length).toBe(2);
    expect(res.model.accTitle).toBe('My Diagram');
    expect(res.model.accDescr).toContain('Multi line');
    // Callback ignored warning when claims does not include 'callbacks'
    expect(res.diagnostics.some((d) => d.code === 'CALLBACK_IGNORED')).toBe(true);
    // Out-of-range linkStyle 999 diagnostic
    expect(res.diagnostics.some((d) => d.code === 'LINK_STYLE_INDEX')).toBe(true);
  });

  it('handles graph headers, arrow directions, unknown directions, limits, and error recovery', () => {
    expect(parse('graph TD\nA --> B').model.direction).toBe('TB');
    expect(parse('graph >\nA --> B').model.direction).toBe('LR');
    expect(parse('graph <\nA --> B').model.direction).toBe('RL');
    expect(parse('graph ^\nA --> B').model.direction).toBe('BT');
    expect(parse('graph v\nA --> B').model.direction).toBe('TB');
    expect(parse('flowchart\nA --> B').model.direction).toBe('TB');

    const badDir = parse('flowchart BOGUS\nA --> B');
    expect(badDir.diagnostics.some((d) => d.code === 'UNKNOWN_DIRECTION')).toBe(true);

    // Limits (maxNodes & maxEdges) and claims: ['callbacks']
    const limited = parse('flowchart LR\nA --> B --> C --> D\nclick A call fn()', {
      maxNodes: 2,
      maxEdges: 1,
      claims: ['callbacks'],
    });
    const limitCodes = limited.diagnostics.map((d) => d.code);
    expect(limitCodes).toContain(LIMIT_CODES.maxNodes);
    expect(limitCodes).toContain(LIMIT_CODES.maxEdges);
    expect(limitCodes).not.toContain('CALLBACK_IGNORED');

    // Syntax errors & recovery across statements, unclosed brackets, malformed click/linkStyle/class
    const broken = parse(
      [
        'flowchart LR',
        '  A[unclosed',
        '  B((unclosed ellipse',
        '  C[/unclosed trap',
        '  D["`unclosed md',
        '  E@{ unclosed data',
        '  --> orphan',
        '  click',
        '  linkStyle',
        '  classDef',
        '  class',
        '  style',
        '  end',
        '  OK --> GOOD',
      ].join('\n')
    );
    expect(broken.diagnostics.length).toBeGreaterThanOrEqual(10);
    expect(broken.diagnostics.every((d) => d.severity === 'error')).toBe(true);
    expect(broken.model.vertices.has('OK')).toBe(true);
    expect(broken.model.vertices.has('GOOD')).toBe(true);
  });

  it('exercises probe completions, helper functions, and edge/shape-data helpers', () => {
    const src = 'flowchart LR\n  A[Hello] --> B\n  class A foo\n  click A href "https://x" _top\n';
    for (const offset of [0, 10, 14, 24, 34, 48]) {
      const pre = preprocess(src);
      const p = new TestFlowParser(src, pre, { probe: offset });
      p.parse();
      const h = p.probeHelpers();
      expect(h.raw(0)).toBe('flowchart');
      expect(h.tokStart(0)).toBe(0);
      expect(h.tokEnd(0)).toBe(9);
      expect(h.keywordBefore(9, 'flowchart')).toBe(0);
      expect(h.lineBreakAfter(0)).toBe(12);
      expect(h.found()).toBe('the end of the text');
    }

    // listed() helper on FlowBuilderBase
    const listedRes = parse('flowchart LR\nA --> B').model.testListed([
      'A',
      ['B', 'A', 'C'],
      { stmt: 'dir', value: 'LR' },
    ]);
    expect(listedRes.nodeList).toEqual(['A', 'B', 'C']);
    expect(listedRes.dir).toBe('LR');

    // shapeDataLabel, flowLabelType, unquoteLabel, countChar
    expect(shapeDataLabel('`bold`', undefined)).toEqual({ text: 'bold', labelType: 'markdown' });
    expect(shapeDataLabel('plain', undefined)).toEqual({ text: 'plain', labelType: 'text' });
    expect(shapeDataLabel('plain', 'string')).toEqual({ text: 'plain', labelType: 'string' });
    expect(shapeDataLabel('plain', 'other')).toEqual({ text: 'plain', labelType: 'markdown' });
    expect(flowLabelType('text')).toBe('text');
    expect(unquoteLabel('"hi"')).toBe('hi');
    expect(unquoteLabel('hi')).toBe('hi');
    expect(countChar('-', '---')).toBe(3);
  });
});
