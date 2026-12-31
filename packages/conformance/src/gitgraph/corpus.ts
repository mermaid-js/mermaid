/**
 * The gitGraph corpora: the e2e fixtures and harvested v12 spec strings, and the lexer gate's
 * set, which adds the rejected parser cases (`corpus/gitGraph-cases.json`), the lexer facts the
 * spec lists (#292 "Parser"), line-separator cases, and a CRLF and a commented copy of every
 * source.
 */
// cspell:words ntitle ntitlex ncommit nbranch nmerge ncheckout gitgraph Graphx NORMALx LRx titled pickx Titlex über
import { corpusJson, fixturesAndSpecs } from '../corpus.ts';
import { commented } from '../sequence/corpus.ts';
import type { CorpusItem } from '../types.ts';

// U+2028 and U+2029: `\s` and v12's comment removal (`^`, multiline) treat them as line
// terminators; NEWLINE, `[^\n\r]` and `\w` do not, and STRING's `\\.` stops at them.
export const LINE_SEPARATORS: CorpusItem[] = [
  'gitGraph commit',
  'gitGraph\n  commit commit',
  'gitGraph\ntitle a b\ncommit',
  'gitGraph\naccTitle: a b\naccDescr: c d\ncommit',
  'gitGraph\naccDescr { a }\ncommit',
  'gitGraph\ncommit msg:"a b"',
  'gitGraph\ncommit msg:"a\\ b"',
  'gitGraph\ncommit\n %% c\ncommit',
  'gitGraph\ncommit %% c commit',
  'gitGraph LR :\ncommit',
  ' gitGraph\ncommit',
  'gitGraph\nbranch a b',
].map((source, k) => ({ id: `line separators ${k}`, source }));

/** The lexer facts the spec probed against 2.0.1 (#292 "Parser"), and the rules' corners. */
export const QUIRKS: CorpusItem[] = [
  // Headers: the colon forms, directions, boundaries, case, statements on the header line.
  'gitGraph:\ncommit',
  'gitGraph :\ncommit',
  'gitGraph TB:\ncommit',
  'gitGraph BT :\ncommit',
  'gitGraph LR\ncommit',
  'gitGraph:TB\ncommit',
  'gitGraph\tTB:\ncommit',
  'gitGraph commit',
  'gitGraph:commit',
  'gitGraph TB: commit',
  'gitGraph%%x\ncommit',
  'gitGraph%x\ncommit',
  'gitGraphx\ncommit',
  'gitGraph.x\ncommit',
  'gitGraph-x\ncommit',
  'gitGraph:x\ncommit',
  'gitGraph\ngitGraph\ncommit',
  'gitGraph\nGITGRAPH\ngitgraph\ncommit',
  'gitGraph TBx:\ncommit',
  'gitGraph LR-:\ncommit',
  'gitGraph\nLR\nTB\nBT\nLRx\nlr',
  // Keywords that start a longer name yield to REFERENCE; colon keywords do not.
  'gitGraph\ncommits\ncherry-pick03\nmerged\nNORMALx\nHIGHLIGHTs\nREVERSE_',
  'gitGraph\ncommit:\ncommit-x\ncommit.x\ncommit.\ncommit/\ncommit/x',
  'gitGraph\ncheckout-\nswitch.a\nbranch_\nmerge-/',
  'gitGraph\ncommitid:"x"',
  'gitGraph\ncommit id:"a"msg:"b"tag:"c"type:HIGHLIGHT',
  'gitGraph\ncommit id :"a" msg : "b"',
  'gitGraph\ncommit idx:"a" ids:"b" message:"c"',
  'gitGraph\ncommit type:NORMAL\ncommit type: REVERSE\ncommit type:HIGHLIGHT\ncommit type:REVERSEd',
  'gitGraph\ncommit type:normal',
  'gitGraph\ncommit\nCommit\nCOMMIT',
  'gitGraph\ncommit "message" "two"',
  'gitGraph\ncommit tag:"a" tag:"b" tag:""',
  'gitGraph\ncommit\nbranch b order:1\nbranch c order: 2\nbranch d order:  10',
  'gitGraph\ncherry-pick id:"a" parent:"b" tag:"c"',
  'gitGraph\ncherry-pick\ncherry-\ncherry-pickx\ncherry',
  'gitGraph\nmerge a id:"m" tag:"t" type:REVERSE',
  'gitGraph\nparent:x order:y type:z msg:w tag:v id:u',
  'gitGraph\nparent: order: type: msg: tag: id: :',
  // TITLE does not yield (D269); the blanks before it and the accessibility tokens stay in.
  'gitGraph\nbranch titled',
  'gitGraph\ntitlex\ncommit',
  'gitGraph\n  title  x  %% c\ncommit',
  'gitGraph\ntitle\ncommit',
  'gitGraph\ntitle%%x\ncommit',
  'gitGraph\ntitle \ncommit',
  'gitGraph title t\ncommit',
  'gitGraph\ncommit msg:"a" title x',
  'gitGraph\naccTitle: a %% b\naccDescr : c %% d\ncommit',
  'gitGraph\naccDescr {\n  one\n\n  two\n}\ncommit',
  'gitGraph\naccDescr\n\n{x}\ncommit',
  'gitGraph\naccDescr { never closed\ncommit',
  'gitGraph\naccTitle x\ncommit',
  'gitGraph\naccTitlex: y\naccDescription: z',
  '---\ntitle: Front\n---\ngitGraph\ntitle In text\ncommit',
  // INT outranks REFERENCE and gives up a digit before a dot.
  'gitGraph\nbranch 123',
  'gitGraph\nbranch 10abc',
  'gitGraph\nbranch 1.0.1',
  'gitGraph\nbranch 1.5',
  'gitGraph\nbranch 10.5',
  'gitGraph\nbranch b order: 1.5',
  'gitGraph\nbranch b order: 01',
  'gitGraph\nbranch b order: 0.5',
  'gitGraph\nbranch b order: 100',
  'gitGraph\nbranch b order: -1',
  'gitGraph\nbranch 0x1\nbranch 007\nbranch 99.',
  // References: the characters they take, where they stop.
  'gitGraph\nbranch feature/test-branch\nbranch my-feature_branch\nbranch v1.0.2-MDR',
  'gitGraph\nbranch a.\nbranch a/\nbranch a-\nbranch a..b\nbranch a./',
  'gitGraph\nbranch _x\nbranch x_\nbranch 9a\nbranch a.-',
  'gitGraph\nbranch über',
  'gitGraph\nbranch 😀\ncommit',
  'gitGraph\nbranch "quoted name"\nbranch \'single\'',
  // Strings: either quote, escapes, line breaks inside, unterminated.
  'gitGraph\ncommit msg:"a\\"b" tag:\'c\\\'d\' id:"e\\\\"',
  'gitGraph\ncommit msg:"a\nb"',
  'gitGraph\ncommit msg:"a\\\nb"',
  'gitGraph\ncommit msg:"never closed\ncommit',
  "gitGraph\ncommit msg:'never closed",
  'gitGraph\ncommit msg:"<b class="x">bold</b>"',
  'gitGraph\ncommit msg:"Fix issue #123: Handle errors"',
  // Stray characters: one error, the characters skipped, lexing goes on.
  'gitGraph\n-x\ncommit',
  'gitGraph\ncommit;',
  'gitGraph\ncommit id:"a";\ncommit',
  'gitGraph\ncommit @ commit',
  'gitGraph\ncommit msg:"😀"',
  'gitGraph\ncommit\n\t\n  \ncommit',
  // Hidden tokens left in the text v12 lexed; entities and dropped semicolons.
  'gitGraph\ncommit %% trailing\ncommit %%',
  'gitGraph\ncommit %%{init: {}}%%\ncommit',
  'gitGraph\ncommit %%{ x }%%y\ncommit',
  'gitGraph\n---\nbody: yaml\n---\ncommit',
  'gitGraph\n---\nnever closed\ncommit',
  'gitGraph\ncommit\n---\n---\ncommit\n---\n---\n',
  'gitGraph\ncommit msg:"a #quot;b#quot; #9829;"',
  'gitGraph\ncommit msg:"style a:#f00;"',
  'gitGraph\naccTitle: classDef x:#f00; y;\ncommit',
  // Line breaks, blank-only bodies, leading blanks.
  'gitGraph',
  'gitGraph\n\n\n',
  '   gitGraph   \n\t\n  commit  \n',
  'gitGraph\rcommit\rcommit',
  'gitGraph\r\ncommit\r\n\r\ncommit\r\n',
  '%% lead\ngitGraph\ncommit',
  // The words of v13's `click` statement are branch names to v12, and still are.
  'gitGraph\ncommit\nbranch click\ncommit\nbranch tag\ncommit\nbranch _blank\ncommit\ncheckout click\nmerge tag\nmerge _blank',
].map((source, k) => ({ id: `quirk ${k}`, source }));

/**
 * The parser and model cases v12 rejects (`corpus/gitGraph-cases.json`, #370): each of v12's DB
 * checks, keywords as branch names, and several errors in one text. The cases v12 renders are
 * e2e fixtures (`e2e/diagrams/git/nightly-check/98-…` to `128-…`).
 */
export const gitGraphCases = (): CorpusItem[] => corpusJson('gitGraph-cases.json');

/**
 * v13's own `click` statement (mermaid-js/mermaid#5599). v12 rejects it, so these are not in the
 * gate corpus: only the grammar file and the hand-written parser are compared over them.
 */
export const CLICKS: CorpusItem[] = [
  'click commit "A" "https://example.com"',
  "click commit A 'https://example.com' 'Tip'",
  'click branch dev "/b" _blank',
  'click branch "dev" "/b" "Tip" _self',
  'click tag "v1" "/t" "Tip" "_top"',
  'click tag v1 "/t" _parent %% c',
  'click tag tag "/t"\nclick branch click "/c"\nclick commit _blank "/d" _blank',
  'click',
  'click A "/a"',
  'click commit "/a"',
  'click commit A',
  'click commit A "/a" "Tip" "_top" "x"',
  'click commit A "/a" _top "Tip"',
  'click commit A "/a" window',
  'click merge A "/a"',
  'click tag: "v1" "/a"',
  'commit click commit A "/a"',
].map((body, k) => ({
  id: `click ${k}`,
  source: `gitGraph\ncommit id:"A" tag:"v1"\nbranch dev\ncommit\n${body}\ncommit`,
}));

/**
 * Unclosed `%%{` directives. v12's directive regex removed one with the word after its name, or
 * with every line after it, and core's preprocess gives it the same span with an
 * `UNCLOSED_DIRECTIVE` warning (D884), so the gate compares these like any other source.
 */
export const UNCLOSED_DIRECTIVES: CorpusItem[] = [
  'gitGraph\n%%{ never closed\ncommit',
  'gitGraph\n%%{init: {\ncommit',
].map((source, k) => ({ id: `unclosed directive ${k}`, source }));

/** The gitGraph corpus: the e2e fixtures and the harvested v12 spec strings. */
export const gitGraphCorpus = (): Promise<CorpusItem[]> =>
  fixturesAndSpecs('gitGraph', { dir: 'git' });

/** The corpus, the rejected cases, the cases above, and a CRLF and a commented copy of each. */
export async function gitGraphGateCorpus(): Promise<CorpusItem[]> {
  const all = [
    ...(await gitGraphCorpus()),
    ...LINE_SEPARATORS,
    ...QUIRKS,
    ...gitGraphCases(),
    ...UNCLOSED_DIRECTIVES,
  ];
  return [
    ...all,
    ...all.map((item) => ({ id: `${item.id} (CRLF)`, source: item.source.replace(/\n/g, '\r\n') })),
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
  ];
}
