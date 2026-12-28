/** The parser with notes, for what is loaded apart from a render: the language facet and the specs. */
import { FlowchartLexer } from './lexer.ts';
import { notesSyntax } from './notes.ts';
import { DIALECT, FlowchartParser, TABLE_DIALECT } from './parser.ts';

export const { lex: lexWithNotes, parse: parseWithNotes } = notesSyntax(
  FlowchartLexer,
  FlowchartParser,
  DIALECT,
  TABLE_DIALECT
);
