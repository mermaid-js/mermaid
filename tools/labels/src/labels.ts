/**
 * The repository's labels (D954): reads `.github/labels.yml`, expands the generated families
 * from the packages, and checks the result. Everything else in this folder starts here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export const ROOT = join(import.meta.dirname, '..', '..', '..');
export const LABELS_FILE = '.github/labels.yml';

/** GitHub refuses a longer label description. */
const MAX_DESCRIPTION = 100;
const COLOUR = /^[\da-f]{6}$/;
const VALUE = /^[\d a-z-]+$/;

export interface LabelEntry {
  readonly description: string;
  readonly owner?: string;
  readonly paths?: readonly string[];
  /** A file outside the workflows that reads the label; it must name it. */
  readonly readBy?: string;
}
export interface FamilyEntry {
  readonly colour: string;
  readonly owner?: string;
  readonly generate?: 'diagrams' | 'plugins';
  /** The description of a generated label; `{name}` is its value. */
  readonly description?: string;
  readonly limit?: number;
  readonly keywords?: Readonly<Record<string, LabelEntry>>;
  readonly labels?: Readonly<Record<string, LabelEntry>>;
}
export interface LabelsFile {
  readonly families: Readonly<Record<string, FamilyEntry>>;
  readonly kept: Readonly<Record<string, { readonly colour: string }>>;
  readonly renamed: Readonly<Record<string, string>>;
}

/** One label as GitHub holds it, plus what the generated files need. */
export interface Label {
  readonly name: string;
  readonly family: string;
  readonly value: string;
  readonly colour: string;
  /** The description without the owner. */
  readonly about: string;
  readonly owner: string;
  /** What GitHub stores: `<about>. Owner: <owner>.` */
  readonly description: string;
  readonly paths: readonly string[];
  readonly readBy?: string;
  /** From the packages, from the keyword list, or listed in the family. */
  readonly kind: LabelKind;
}

export type LabelKind = 'generated' | 'keyword' | 'listed';

export interface Packages {
  /** `<id>` of every `packages/diagram-<id>`. */
  readonly diagrams: readonly string[];
  /** `<name>` of every `packages/plugin-<name>`, and `layout-<name>` of every layout package. */
  readonly plugins: readonly string[];
  /** Every keyword in a diagram package's `mermaid.types`, by package id. */
  readonly types: ReadonlyMap<string, readonly string[]>;
}

export const loadLabelsFile = (root = ROOT): LabelsFile =>
  parse(readFileSync(join(root, LABELS_FILE), 'utf8')) as LabelsFile;

const folders = (root: string): string[] =>
  readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

function diagramTypes(root: string, folder: string): readonly string[] {
  const manifest = JSON.parse(
    readFileSync(join(root, 'packages', folder, 'package.json'), 'utf8')
  ) as { mermaid?: { types?: string[] } };
  return manifest.mermaid?.types ?? [];
}

export function readPackages(root = ROOT): Packages {
  const all = folders(root);
  const diagramFolders = all.filter((name) => name.startsWith('diagram-'));
  return {
    diagrams: diagramFolders.map((name) => name.slice('diagram-'.length)),
    plugins: all
      .filter((name) => name.startsWith('plugin-') || name.startsWith('layout-'))
      .map((name) => name.replace(/^plugin-/, '')),
    types: new Map(
      diagramFolders.map((name) => [name.slice('diagram-'.length), diagramTypes(root, name)])
    ),
  };
}

function folderOf(kind: 'diagrams' | 'plugins', value: string): string {
  if (kind === 'diagrams') return `packages/diagram-${value}`;
  return value.startsWith('layout-') ? `packages/${value}` : `packages/plugin-${value}`;
}

function label(
  family: string,
  value: string,
  entry: FamilyEntry,
  item: LabelEntry,
  kind: LabelKind
): Label {
  const owner = item.owner ?? entry.owner ?? '';
  return {
    name: `${family}: ${value}`,
    family,
    value,
    colour: entry.colour,
    about: item.description,
    owner,
    description: `${item.description}. Owner: ${owner}.`,
    paths: item.paths ?? [],
    ...(item.readBy === undefined ? {} : { readBy: item.readBy }),
    kind,
  };
}

function generatedLabels(family: string, entry: FamilyEntry, packages: Packages): Label[] {
  if (entry.generate === undefined) return [];
  const kind = entry.generate;
  const values = kind === 'diagrams' ? packages.diagrams : packages.plugins;
  const template = entry.description ?? '{name}';
  return values.map((value) =>
    label(
      family,
      value,
      entry,
      { description: template.replace('{name}', value), paths: [`${folderOf(kind, value)}/**`] },
      'generated'
    )
  );
}

/** Every label of the families, in file order, the generated ones first in each family. */
export function expandLabels(file: LabelsFile, packages: Packages): Label[] {
  return Object.entries(file.families).flatMap(([family, entry]) => [
    ...generatedLabels(family, entry, packages),
    ...Object.entries(entry.keywords ?? {}).map(([value, item]) =>
      label(family, value, entry, item, 'keyword')
    ),
    ...Object.entries(entry.labels ?? {}).map(([value, item]) =>
      label(family, value, entry, item, 'listed')
    ),
  ]);
}

/** The families with a limit, and the limit. */
export const familyLimits = (file: LabelsFile): ReadonlyMap<string, number> =>
  new Map(
    Object.entries(file.families).flatMap(([family, entry]) =>
      entry.limit === undefined ? [] : [[family, entry.limit] as const]
    )
  );

function labelProblems(labels: readonly Label[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const l of labels) {
    const key = l.name.toLowerCase();
    if (seen.has(key)) problems.push(`"${l.name}" is defined twice`);
    seen.add(key);
    if (!VALUE.test(l.value))
      problems.push(`"${l.name}": a value is lower case letters, digits, spaces and dashes`);
    if (!COLOUR.test(l.colour))
      problems.push(`"${l.name}": colour "${l.colour}" is not six lower-case hex digits`);
    if (l.owner === '') problems.push(`"${l.name}" names no owner`);
    if (l.description.length > MAX_DESCRIPTION)
      problems.push(
        `"${l.name}": the description is ${l.description.length} characters; GitHub takes ${MAX_DESCRIPTION}`
      );
  }
  return problems;
}

function familyProblems(file: LabelsFile, labels: readonly Label[]): string[] {
  const names = new Set(labels.map((l) => l.name));
  return [...familyLimits(file).keys()]
    .filter((family) => !names.has(`${family}: several`))
    .map((family) => `family "${family}" has a limit but no "${family}: several" label`);
}

function keywordProblems(file: LabelsFile, packages: Packages): string[] {
  const served = new Set([...packages.types.values()].flat());
  return Object.values(file.families).flatMap((entry) =>
    Object.keys(entry.keywords ?? {}).flatMap((keyword) => {
      if (packages.diagrams.includes(keyword))
        return [`keyword "${keyword}" is a package of its own; take it out of the keywords`];
      return served.has(keyword)
        ? []
        : [`keyword "${keyword}" is in no diagram package's mermaid.types any more`];
    })
  );
}

/** Two renames onto one label: GitHub can rename only one of them, so the other would be lost. */
function sharedTargets(renamed: LabelsFile['renamed']): string[] {
  const first = new Map<string, string>();
  return Object.entries(renamed).flatMap(([from, to]) => {
    const earlier = first.get(to.toLowerCase());
    first.set(to.toLowerCase(), earlier ?? from);
    return earlier === undefined ? [] : [`renames "${earlier}" and "${from}" both go to "${to}"`];
  });
}

function renameProblems(file: LabelsFile, labels: readonly Label[]): string[] {
  const names = new Set([...labels.map((l) => l.name), ...Object.keys(file.kept)]);
  return [
    ...Object.entries(file.renamed).flatMap(([from, to]) => [
      ...(names.has(to) ? [] : [`rename "${from}" → "${to}": "${to}" is not a label`]),
      ...(names.has(from) ? [`rename "${from}": "${from}" is still a label`] : []),
    ]),
    ...sharedTargets(file.renamed),
  ];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A colour must be a quoted string: YAML reads an unquoted `123456` as a number. */
function colourProblems(where: string, colour: unknown): string[] {
  if (typeof colour !== 'string')
    return [`${where}: colour ${String(colour)} is not a string; quote it`];
  return COLOUR.test(colour)
    ? []
    : [`${where}: colour "${colour}" is not six lower-case hex digits`];
}

function entryProblems(name: string, item: unknown): string[] {
  if (!isRecord(item) || Object.keys(item).length === 0) return [`"${name}" is empty`];
  const description = item.description;
  return typeof description === 'string' && description.trim() !== ''
    ? []
    : [`"${name}" has no description`];
}

const entries = (value: unknown): [string, unknown][] =>
  isRecord(value) ? Object.entries(value) : [];

function familyShapeProblems(family: string, entry: unknown): string[] {
  if (!isRecord(entry)) return [`family "${family}" is empty`];
  const template = entry.generate !== undefined && typeof entry.description !== 'string';
  return [
    ...colourProblems(`family "${family}"`, entry.colour),
    ...(template ? [`family "${family}" generates labels but has no description`] : []),
    ...[...entries(entry.keywords), ...entries(entry.labels)].flatMap(([value, item]) =>
      entryProblems(`${family}: ${value}`, item)
    ),
  ];
}

/** What the YAML must look like before the labels can be expanded at all. */
function shapeProblems(file: unknown): string[] {
  if (!isRecord(file)) return ['the file holds no mapping'];
  const sections = (['families', 'kept', 'renamed'] as const).filter((key) => !isRecord(file[key]));
  if (sections.length > 0) return sections.map((key) => `\`${key}:\` is not a mapping`);
  return [
    ...entries(file.families).flatMap(([family, entry]) => familyShapeProblems(family, entry)),
    ...entries(file.kept).flatMap(([name, kept]) =>
      isRecord(kept) ? colourProblems(`"${name}"`, kept.colour) : [`kept "${name}" is empty`]
    ),
    ...entries(file.renamed)
      .filter(([, to]) => typeof to !== 'string' || to === '')
      .map(([from]) => `rename "${from}" names no label`),
  ];
}

/**
 * Everything wrong with the labels file against these packages; empty when it is sound. A file
 * whose shape is wrong reports only that, since its labels cannot be expanded.
 */
export function labelsFileProblems(file: LabelsFile, packages: Packages): string[] {
  const shape = shapeProblems(file);
  if (shape.length > 0) return shape;
  const labels = expandLabels(file, packages);
  return [
    ...labelProblems(labels),
    ...familyProblems(file, labels),
    ...keywordProblems(file, packages),
    ...renameProblems(file, labels),
  ];
}

/** The labels file and its labels for the packages in `root`. Throws when the file has a problem. */
export function loadSoundLabels(root = ROOT): { file: LabelsFile; labels: Label[] } {
  const file = loadLabelsFile(root);
  const packages = readPackages(root);
  const problems = labelsFileProblems(file, packages);
  if (problems.length > 0) throw new Error(`${LABELS_FILE}:\n  ${problems.join('\n  ')}`);
  return { file, labels: expandLabels(file, packages) };
}
