import { Kind, sourceView } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { flowChars, flowKeywords } from './flow-dialect.ts';
import type { FlowKinds } from './flow-kinds.ts';
import { FlowLexer } from './flow-lexer.ts';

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

const KEYWORDS = flowKeywords([]);
const DIALECT = {
  kinds: KINDS,
  chars: flowChars(false, false, KEYWORDS),
  keywords: KEYWORDS,
  charsPerToken: 4,
  trim: false,
};

class WordOverrideLexer extends FlowLexer {
  readonly wordCalls: number[] = [];

  protected link(): boolean {
    return false;
  }

  protected blankRule(): boolean {
    const e = this.newlineEnd(this.p);
    if (e >= 0) {
      this.emit(Kind.Newline, this.p, e);
      return true;
    }
    return this.token(KINDS.Space, 1);
  }

  protected edgeText(): boolean {
    return false;
  }

  protected labelToken(): boolean | undefined {
    return undefined;
  }

  protected ellipseRun(q: number): number {
    return q;
  }

  protected override word(c: number): boolean {
    this.wordCalls.push(c);
    return super.word(c);
  }
}

describe('FlowLexer.word override', () => {
  it('calls overridden word() for ASCII node characters without direction or `@`', () => {
    const src = 'A';
    const lexer = new WordOverrideLexer(src, 0, sourceView(src, 0, []), false, DIALECT);
    lexer.run();
    expect(lexer.wordCalls).toEqual([65]);
  });
});
