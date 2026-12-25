// cspell:ignore cyne agentflows
/**
 * The cases of `detection.spec.ts` (#469), which the spec compares with v12's `detectType` and
 * the capture command captures, lines `detection/<hash>` (D863, #1618, `capture/cases.ts`).
 */
import type { Case } from './capture/cases.ts';

/** The id prefix of a detection case's capture line. */
export const DETECTION = 'detection';

/** A header each type's v12 detector takes on its own. */
export const HEADERS: Readonly<Record<string, string>> = {
  'flowchart-elk': 'flowchart-elk',
  mindmap: 'mindmap',
  architecture: 'architecture-beta',
  agentflow: 'agentflow-beta',
  c4beta: 'c4-beta',
  c4: 'C4Context',
  kanban: 'kanban',
  classDiagram: 'classDiagram',
  er: 'erDiagram',
  gantt: 'gantt',
  info: 'info',
  pie: 'pie',
  requirement: 'requirementDiagram',
  sequence: 'sequenceDiagram',
  swimlane: 'swimlane-beta',
  'flowchart-v2': 'flowchart',
  timeline: 'timeline',
  gitGraph: 'gitGraph',
  stateDiagram: 'stateDiagram-v2',
  journey: 'journey',
  quadrantChart: 'quadrantChart',
  sankey: 'sankey-beta',
  packet: 'packet-beta',
  xychart: 'xychart-beta',
  block: 'block-beta',
  eventmodeling: 'eventmodeling',
  treeView: 'treeView-beta',
  radar: 'radar-beta',
  ishikawa: 'ishikawa-beta',
  treemap: 'treemap',
  railroad: 'railroad-beta',
  railroadEbnf: 'railroad-ebnf-beta',
  railroadAbnf: 'railroad-abnf-beta',
  railroadPeg: 'railroad-peg-beta',
  venn: 'venn-beta',
  wardley: 'wardley-beta',
  cynefin: 'cynefin-beta',
  usecase: 'usecase-beta',
  json: 'json',
  yaml: 'yaml',
  zenuml: 'zenuml',
  orgchart: 'orgchart-beta',
};

/**
 * The capture each row's cases are lines of (`capture/cases.ts`): the type whose parity adapter
 * reports the row's v12 type (flowchart's reports `swimlane` too). A row no adapter reports
 * (`c4beta` and `json`, which v12 lacks) is captured with flowchart, v12's default diagram. `capture/cases.spec.ts` checks this against the adapters.
 */
export const CAPTURE_OF: Readonly<Record<string, string>> = {
  'flowchart-elk': 'flowchart',
  mindmap: 'mindmap',
  architecture: 'architecture',
  agentflow: 'agentflow',
  c4beta: 'flowchart',
  c4: 'c4',
  kanban: 'kanban',
  classDiagram: 'class',
  er: 'er',
  gantt: 'gantt',
  info: 'info',
  pie: 'pie',
  requirement: 'requirement',
  sequence: 'sequence',
  swimlane: 'flowchart',
  'flowchart-v2': 'flowchart',
  timeline: 'timeline',
  gitGraph: 'gitgraph',
  stateDiagram: 'state',
  journey: 'journey',
  quadrantChart: 'quadrant',
  sankey: 'sankey',
  packet: 'packet',
  xychart: 'xychart',
  block: 'block',
  eventmodeling: 'eventmodeling',
  treeView: 'treeView',
  radar: 'radar',
  ishikawa: 'ishikawa',
  treemap: 'treemap',
  railroad: 'railroad',
  railroadEbnf: 'railroad',
  railroadAbnf: 'railroad',
  railroadPeg: 'railroad',
  venn: 'venn',
  wardley: 'wardley',
  cynefin: 'cynefin',
  usecase: 'usecase',
  json: 'flowchart',
  yaml: 'flowchart',
  zenuml: 'flowchart',
  orgchart: 'flowchart',
};

/** A case about detector row `row`. */
export const detectionCase = (row: string, text: string): Case => {
  const type = CAPTURE_OF[row];
  if (type === undefined) throw new Error(`detection: no capture for row ${row}`);
  return { type, text };
};

export const BODY = '\n  x\n';

/**
 * Types with no v12 oracle: v12 does not know them (spec #730's `c4beta`, spec #1519's
 * `json`), so v12's
 * `detectType` rejects their header and there is nothing to compare v13 with. They are held to
 * the rule the cases show for every other type, that a comment or directive around the header does
 * not change the type, and to their own probes in `detection.spec.ts`. The comparison with v12 stays for every
 * other type, and for these it says only that v12 rejects them, so a v12 that gains the type
 * fails here and the exception is removed.
 */
export const NO_V12_ORACLE: ReadonlySet<string> = new Set([
  'c4beta',
  'json',
  'yaml',
  'zenuml',
  'orgchart',
]);

/** The cases for one header. */
export function cases(h: string): [name: string, text: string][] {
  const k = Math.ceil(h.length / 2);
  return [
    ['header alone', h + BODY],
    ['comment, no line break', `${h}%% c`],
    ['comment, then a body', `${h}%% c${BODY}`],
    ['spaced comment, then a body', `${h} %% c${BODY}`],
    ['directive after it', `${h} %%{init: {}}%%${BODY}`],
    ['directive right after it', `${h}%%{init: {}}%%${BODY}`],
    ['directive inside the keyword', `${h.slice(0, k)}%%{init: {}}%%${h.slice(k)}${BODY}`],
  ];
}

/**
 * Order: a row that matches only v12's text comes before a later row that matches the raw
 * body. v13 tries both texts row by row, so the earlier row wins, as in v12. The third element
 * is the row the case is about.
 */
export const ORDER: [name: string, text: string, row: string][] = [
  [
    'flowchart-elk split by a directive (flowchart-v2 matches the raw body)',
    'flowchart%%{init: {}}%%-elk TD\n  a\n',
    'flowchart-elk',
  ],
  [
    'classDiagram split by a directive (none matches raw)',
    'class%%{init: {}}%%Diagram\n  a\n',
    'classDiagram',
  ],
  [
    'C4 name in a comment line after a flowchart header',
    'flowchart LR\n  %% C4Container\n  a\n',
    'flowchart-v2',
  ],
];

/**
 * A keyword split by a directive whose span v12's regex read otherwise: v12 left part of it in
 * the text, so the keyword was broken; core removes all of it and the keyword matches.
 */
export const DIRECTIVE_SPLITS: [name: string, text: string, row: string][] = [
  [
    'keyword split by a one-line directive with two value words',
    'cyne%%{init: x y}%%fin-beta\n  a\n',
    'cynefin',
  ],
  [
    'keyword split by a directive holding a lone CR',
    'cyne%%{init: {\r}}%%fin-beta\n  a\n',
    'cynefin',
  ],
  ['keyword split by a directive holding U+2028', 'pi%%{init: { }}%%e\n  a\n', 'pie'],
];

/**
 * The bare `agentflow` header (mermaid-js/mermaid#8834, in 12.4.0), whose detector is
 * `/^\s*agentflow(?:-beta)?(?=\s|;|$)/`: the ten cases of v12's `afDetector.spec.ts`, each with
 * the type v12's `detectType` gives it (`undefined`: no diagram). A case v12 reads as a flowchart
 * is a line of flowchart's capture, the others of agentflow's ({@link keywordCase}).
 */
export const AGENTFLOW_KEYWORD: [name: string, text: string, v12: string | undefined][] = [
  ['the bare keyword', 'agentflow TB\n  a --> b', 'agentflow'],
  ['the bare keyword with no direction', 'agentflow\n  a --> b', 'agentflow'],
  ['the bare keyword after leading whitespace', '\n  agentflow LR\n  a --> b', 'agentflow'],
  ['the beta keyword', 'agentflow-beta TB\n  a --> b', 'agentflow'],
  ['the beta keyword with no direction', 'agentflow-beta\n  a --> b', 'agentflow'],
  ['a flowchart', 'flowchart TB\n  a --> b', 'flowchart-v2'],
  ['a longer word starting with the keyword', 'agentflows TB\n  a --> b', undefined],
  ['an unknown suffix', 'agentflow-alpha TB\n  a --> b', undefined],
  ['an underscore suffix', 'agentflow_beta TB\n  a --> b', undefined],
  ['a flowchart with a node called agentflow', 'flowchart TB\n  agentflow --> b', 'flowchart-v2'],
];

/** An {@link AGENTFLOW_KEYWORD} case, about the row of the type v12 gives it, else agentflow's. */
export const keywordCase = (text: string, v12 = 'agentflow'): Case => detectionCase(v12, text);

/** Pieces the seeded mixes put inside or after a header, one or two at a time. */
export const FRAGMENTS = [
  '%% c\n',
  ' %% c\n',
  '%% c',
  '%%',
  '%%{init: {}}%%',
  '%%{ wrap }%%',
  '%%{init: x}%%',
  '%%{init: x y}%%',
  '%%{wrap x}%%',
  '%%{init : {"a": "}"}}%%',
  '%%{init: {\r\n}}%%',
  '%%{init: {\r}}%%',
  '%%{init: { }}%%',
  '%%{init:\n{}}%%',
  '%%{init: {}} %%',
  '%%{ \n init: {}}%%',
  '%%{{}}%%',
  '%%{init: {}}%% %% c\n',
  ' ',
  '\n',
  ':',
];
export const TAILS = [BODY, '', '\n', '\r\n  x\n'];

/** The number of seeded mixes compared with v12. */
export const V12_MIXES = 3000;

/** The seeded mixes of every v12 header with comment and directive pieces, in order. */
export function v12Mixes(): (Case & { row: string })[] {
  let seed = 469;
  const next = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const headers = Object.entries(HEADERS).filter(([type]) => !NO_V12_ORACLE.has(type));
  const mixes: (Case & { row: string })[] = [];
  for (let i = 0; i < V12_MIXES; i++) {
    const [row, h] = headers[next(headers.length)]!;
    const cut = next(h.length + 1);
    const pieces = Array.from({ length: 1 + next(2) }, () => FRAGMENTS[next(FRAGMENTS.length)]);
    const text = h.slice(0, cut) + pieces.join('') + h.slice(cut) + TAILS[next(TAILS.length)]!;
    mixes.push({ ...detectionCase(row, text), row });
  }
  return mixes;
}

/**
 * Every case the spec asks v12 about: each header alone, the cases, order, splits, the agentflow
 * keyword cases and mixes.
 */
export function detectionCases(): Case[] {
  return [
    ...Object.entries(HEADERS).map(([row, h]) => detectionCase(row, h + BODY)),
    ...Object.entries(HEADERS)
      .filter(([row]) => !NO_V12_ORACLE.has(row))
      .flatMap(([row, h]) => cases(h).map(([, text]) => detectionCase(row, text))),
    ...[...ORDER, ...DIRECTIVE_SPLITS].map(([, text, row]) => detectionCase(row, text)),
    ...AGENTFLOW_KEYWORD.map(([, text, v12]) => keywordCase(text, v12)),
    ...v12Mixes(),
  ];
}
