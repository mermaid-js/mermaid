/**
 * The files `pnpm gen:labels` writes from `.github/labels.yml` (D954): the PR path labeler's
 * rules, the agents' label reference, and the label tables of the contributor page.
 */
import { familyLimits, type Label, type LabelsFile } from './labels.ts';

export const LABELER_FILE = '.github/labeler.yml';
export const AGENT_DOC = 'docs/agents/triage-labels.md';
export const CONTRIBUTOR_PAGE = 'packages/docs/community/issues-and-labels.md';
/** Every label name in the file, for the workflow scripts, which cannot read YAML. */
export const DEFINED_LABELS = 'tools/labels/src/generated/defined-labels.json';

export const renderDefinedLabels = (file: LabelsFile, labels: readonly Label[]): string =>
  `${JSON.stringify([...labels.map((l) => l.name), ...Object.keys(file.kept)].sort(), null, 2)}\n`;

export const SECTION_START =
  '<!-- Generated from .github/labels.yml by `pnpm gen:labels`. Do not edit by hand. -->';
export const SECTION_END = '<!-- End of generated section. -->';

const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const code = (text: string): string => `\`${text}\``;
const cell = (text: string): string => text.replaceAll('|', '\\|');

/** actions/labeler's configuration: one rule per label with paths. */
export function renderLabeler(labels: readonly Label[]): string {
  const rules = labels
    .filter((l) => l.paths.length > 0)
    .map((l) =>
      [
        `${quote(l.name)}:`,
        '  - changed-files:',
        '      - any-glob-to-any-file:',
        ...l.paths.map((path) => `          - ${quote(path)}`),
      ].join('\n')
    );
  return [
    '# Generated from .github/labels.yml by `pnpm gen:labels` (D954). Do not edit by hand.',
    '# The rules of the PR path labeler (pr-labeler.yml, actions/labeler).',
    '',
    rules.join('\n\n'),
    '',
  ].join('\n');
}

const inFamily = (labels: readonly Label[], family: string): Label[] =>
  labels.filter((l) => l.family === family);

function table(labels: readonly Label[], withOwner: boolean): string[] {
  const head = withOwner
    ? ['| Label | Means | Owner |', '| --- | --- | --- |']
    : ['| Label | Means |', '| --- | --- |'];
  return [
    ...head,
    ...labels.map((l) =>
      withOwner
        ? `| ${code(l.name)} | ${cell(l.about)} | ${cell(l.owner)} |`
        : `| ${code(l.name)} | ${cell(l.about)} |`
    ),
  ];
}

function list(labels: readonly Label[]): string {
  const names = labels
    .map((l) => l.name)
    .sort()
    .map(code);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The label tables of the contributor page, between {@link SECTION_START} and {@link SECTION_END}. */
export function renderContributorSection(labels: readonly Label[]): string {
  const diagrams = inFamily(labels, 'diagram');
  const plugins = inFamily(labels, 'plugin');
  const named = (ls: readonly Label[]) => ls.filter((l) => l.kind !== 'listed');
  const rest = (ls: readonly Label[]) => ls.filter((l) => l.kind === 'listed');
  return [
    SECTION_START,
    '',
    `**Diagram types:** one label per diagram type: ${list(named(diagrams))}. We also have:`,
    '',
    ...table(rest(diagrams), false),
    '',
    `**Plugins:** one label per optional package: ${list(named(plugins))}. We also have:`,
    '',
    ...table(rest(plugins), false),
    '',
    '**Areas:**',
    '',
    ...table(inFamily(labels, 'area'), false),
    '',
    SECTION_END,
  ].join('\n');
}

/** Replaces the generated section of the contributor page; throws when its markers are gone. */
export function spliceSection(page: string, section: string): string {
  const start = page.indexOf(SECTION_START);
  const end = page.indexOf(SECTION_END);
  if (start < 0 || end < start)
    throw new Error(`${CONTRIBUTOR_PAGE} lost its generated-section markers`);
  return page.slice(0, start) + section + page.slice(end + SECTION_END.length);
}

const FAMILY_TITLES: Readonly<Record<string, string>> = {
  diagram: 'Diagram types',
  plugin: 'Plugins and layouts',
  area: 'Areas',
  needs: 'Needs: queues with an owner that clears them',
  ci: 'CI: labels a workflow reads or writes',
};

/** `docs/agents/triage-labels.md`: every label, for agents that set them. */
/**
 * The roles that `/triage` and the other mattpocock/skills name, and what each is in this tracker.
 * D954 has no state labels, so three roles are an assignee, a comment or a close reason.
 */
const ROLES: readonly (readonly [role: string, here: string, meaning: string])[] = [
  ['needs-triage', '`needs: triage`', 'The triage agent has not finished with this issue'],
  ['needs-info', '`needs: info`', 'Waiting on the reporter for more information'],
  [
    'ready-for-agent',
    'No label: assign the agent, or say so in a comment',
    'Fully specified, ready for an AFK agent',
  ],
  [
    'ready-for-human',
    'No label: assign a person, or say so in a comment',
    'Requires human implementation',
  ],
  ['wontfix', 'No label: close the issue as not planned', 'Will not be actioned'],
];

const roleSection = (): string[] => [
  '## Roles',
  '',
  'Use these for public issues in `mermaid-js/mermaid`. Local tasks use the [file status and blocker rules](issue-tracker.md#claims-and-dependencies).',
  '',
  '| Label in mattpocock/skills | Label in our tracker | Meaning |',
  '| --- | --- | --- |',
  ...ROLES.map(([role, here, meaning]) => `| ${code(role)} | ${here} | ${meaning} |`),
  '',
  "Specs and tasks created by `/to-spec` and `/to-tickets` live in `.scratch/`, skip triage and carry no GitHub labels. Leave the public issue's labels alone when assigning or completing a local task.",
  '',
];

export function renderAgentDoc(file: LabelsFile, labels: readonly Label[]): string {
  const limits = [...familyLimits(file)].map(([family, n]) => `${code(`${family}:`)} ${n}`);
  const families = Object.keys(file.families).flatMap((family) => [
    `## ${FAMILY_TITLES[family] ?? family}`,
    '',
    ...table(inFamily(labels, family), true),
    '',
  ]);
  const kept = Object.keys(file.kept).map((name) => `- ${code(name)}`);
  return [
    '# Triage Labels',
    '',
    '<!-- Generated from .github/labels.yml by `pnpm gen:labels` (D954). Do not edit by hand. -->',
    '',
    'The labels of `mermaid-js/mermaid`, for issues and pull requests, v12 and v13 alike. [`.github/labels.yml`](../../.github/labels.yml) defines them and [Issues, labels and discussions](../../packages/docs/community/issues-and-labels.md) explains them to contributors. To change a label, edit the labels file and run `pnpm gen:labels`; never create one on GitHub by hand.',
    '',
    '## Rules',
    '',
    '- A label says what an issue or pull request is about. It never holds a state that can change while nobody touches it: approved, reproduced, in progress and "good first issue" go in a comment, an assignee or a linked PR, not a label.',
    '- Bug, Feature and Task are GitHub issue types, not labels. Closed issues carry a close reason (completed, not planned, duplicate) instead of a label.',
    '- The triage agent owns the diagram, plugin and area labels on issues and may change or remove labels a person set. On pull requests the path labeler sets them from the files a PR changes.',
    `- Labels per family: at most ${limits.join(', ')}. One more and the family's \`several\` label replaces them (the \`Label limit\` workflow does this).`,
    "- A diagram keyword that is only an alias, such as `c4beta`, `flowchart-elk` or `stateDiagram-v2`, gets its package's label (`diagram: c4`). Only the keywords in the labels file, such as `swimlane`, get labels of their own.",
    '- `needs: triage` means only that the triage agent has not finished with the issue. Only the agent removes it.',
    '- A question opened as an issue goes to GitHub Discussions: the agent opens a discussion in the category that fits, quoting the issue and mentioning its author, links both ways and closes the issue as not planned. When unsure, it adds `needs: decision` instead.',
    '',
    ...roleSection(),
    ...families,
    '## Kept as they are',
    '',
    'Outside the families, and left exactly as they are:',
    '',
    ...kept,
    '',
  ].join('\n');
}
