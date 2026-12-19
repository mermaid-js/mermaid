/**
 * The cases `preprocess.spec.ts` (#208) compares with v12's `parse`: directives around comments
 * and without a name, and front matter js-yaml rejects. The capture command captures v12's
 * answer for each, lines `preprocess/<hash>` (D863, #1618, `capture/cases.ts`).
 */
import type { Case } from './capture/cases.ts';

/** The id prefix of a preprocess case's capture line. */
export const PREPROCESS = 'preprocess';

/** The diagram bodies the directive cases go before, with the capture of each. */
const BODIES: readonly [type: string, body: string][] = [
  ['flowchart', 'flowchart LR\n  A --> B\n'],
  ['class', 'classDiagram\n  class A\n'],
  ['sequence', 'sequenceDiagram\n  A->>B: hi\n'],
  ['er', 'erDiagram\n  A ||--o{ B : x\n'],
  ['state', 'stateDiagram-v2\n  [*] --> A\n'],
];

// v12 reads a directive only where a word follows `%%{` (blanks allowed). A comment line right
// after the opener leaves the rest as diagram text; most grammars then reject it.
const HEADS = [
  '%% c\n%%{init: {"theme": "classic-dark"}}%%\n',
  '%%{\n%% c\ninit: {"theme": "classic-dark"}}%%\n',
  '%%{\n  %% c\n  init: {"theme": "classic-dark"}}%%\n',
  '%%{init:\n%% c\n{"theme": "classic-dark"}}%%\n',
  '%%{\n  init: {"theme": "classic-dark"}}%%\n',
  '%%{}%%\n',
  '%%{ }%%\n',
  '%%{"theme": "classic-dark"}%%\n',
  '%%{: {"theme": "classic-dark"}}%%\n',
];

/** Directives around comments and without a name, before each body and inside it. */
export const DIRECTIVE_CASES: readonly Case[] = [
  ...HEADS.flatMap((head) => BODIES.map(([type, body]) => ({ type, text: head + body }))),
  // ... and inside the body, after the header line.
  ...BODIES.map(([type, body]) => ({ type, text: body.replace('\n', '\n  %%{}%%\n') })),
];

/** Front matter js-yaml rejects: a lone `-` or `?` is an indicator, not text, after `key:` and in a flow collection. */
export const INVALID_YAML = [
  'title: -',
  'title: ?',
  'title: - # c',
  'description: -\n  Vertical (TB) counterpart',
  'config:\n  theme: ?',
  'config: {theme: -}',
  'config:\n  themeVariables: {a: [-]}',
];

/** The flowchart each invalid front matter opens. */
export const invalidYamlCase = (yaml: string): Case => ({
  type: 'flowchart',
  text: `---\n${yaml}\n---\nflowchart LR\n  A\n`,
});

/** Every case the spec asks v12's `parse` about. */
export const preprocessCases = (): Case[] => [
  ...DIRECTIVE_CASES,
  ...INVALID_YAML.map(invalidYamlCase),
];
