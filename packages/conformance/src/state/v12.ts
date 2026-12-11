/**
 * The v12 side of state parity: a plain-data snapshot of what mermaid v12's `StateDB` handed its
 * renderer (`getData()`: the graph `dataFetcher` built), plus classes, links, accessibility
 * fields and the diagram direction. The v13 normaliser (`v13.ts`) produces the same shape from a
 * `StateModel`.
 *
 * Normalisation: v12's entity placeholders are decoded back to what the author wrote; regions
 * (v12's `divider` groups, numbered by a global counter, the last one with a random id) are
 * renamed `<composite>:region<k>` in order within their composite, and the `[*]` states inside
 * them follow; note groups are left out (a note is `{ target, side, text }`).
 */
import { v12DecodeEntities } from '../v12-entities.ts';

/** `diagram.type` mermaid v12 reports for `stateDiagram` and `stateDiagram-v2` alike. */
export const STATE_V12_TYPES = ['stateDiagram'];

export interface StateSnapshot {
  direction: string;
  accTitle: string;
  accDescr: string;
  states: {
    id: string;
    kind: string;
    label: string[];
    parent: string | undefined;
    classes: string[];
    styles: string[];
    dir: string | undefined;
  }[];
  regions: { id: string; parent: string; dir: string }[];
  transitions: { from: string; to: string; label: string }[];
  notes: { target: string; side: string; text: string }[];
  classes: { id: string; styles: string[]; textStyles: string[] }[];
  links: [id: string, url: string, tooltip: string][];
}

interface NodeV12 {
  id: string;
  shape?: string;
  label?: string;
  description?: string[];
  parentId?: string;
  isGroup?: boolean;
  cssClasses?: string;
  cssStyles?: string[];
  dir?: string;
  position?: string;
}

interface EdgeV12 {
  start: string;
  end: string;
  label?: string;
  classes: string;
}

interface StateDbV12 {
  getData(): {
    nodes: NodeV12[];
    edges: EdgeV12[];
    direction: string;
  };
  getClasses(): Map<string, { id: string; styles: string[]; textStyles: string[] }>;
  getLinks(): Map<{ id: string }, { url: string; tooltip: string }>;
  getAccTitle(): string;
  getAccDescription(): string;
}

const KINDS: Record<string, string> = {
  stateStart: 'start',
  stateEnd: 'end',
  fork: 'fork',
  join: 'join',
  choice: 'choice',
};

/** v12 class names on a node, without the `statediagram-…` ones v12 adds. */
export function userClasses(css: string): string[] {
  return css.split(' ').filter((c) => c !== '' && !c.startsWith('statediagram-'));
}

// eslint-disable-next-line mermaid/no-nested-quantifier -- v12's regex byte for byte (dev-only reference)
const unquote = (s: string) => s.replaceAll(/^"+|"+$/g, '');

function renameEndpoint(rename: ReadonlyMap<string, string>, raw: string): string {
  const m = /^(.*)_(start|end)$/.exec(raw);
  if (!m) return raw;
  const scope = rename.get(m[1]!);
  return scope !== undefined ? `${scope}_${m[2]!}` : raw;
}

/** Regions renamed `<composite>:region<k>`, and the `[*]` states in them with them. */
function regionNames(nodes: readonly NodeV12[]): (raw: string) => string {
  const rename = new Map<string, string>();
  const perParent = new Map<string, number>();
  for (const n of nodes.filter((node) => node.shape === 'divider' && node.isGroup)) {
    const parent = n.parentId ?? 'root';
    const k = (perParent.get(parent) ?? 0) + 1;
    perParent.set(parent, k);
    rename.set(n.id, `${parent}:region${k}`);
  }
  return (raw) => rename.get(raw) ?? renameEndpoint(rename, raw);
}

const stateKind = (n: NodeV12): string =>
  n.isGroup ? 'composite' : (KINDS[n.shape ?? ''] ?? 'plain');

const stateLabel = (n: NodeV12, id: (raw: string) => string): string[] => [
  v12DecodeEntities(n.label === n.id ? id(n.id) : (n.label ?? '')),
  ...(n.description ?? []).map(v12DecodeEntities),
];

const parentOf = (n: NodeV12, id: (raw: string) => string): string | undefined =>
  n.parentId === undefined ? undefined : id(n.parentId);

function stateOf(n: NodeV12, id: (raw: string) => string): StateSnapshot['states'][number] {
  return {
    id: id(n.id),
    kind: stateKind(n),
    // A label that is the id is the renamed id.
    label: stateLabel(n, id),
    parent: parentOf(n, id),
    classes: userClasses(n.cssClasses ?? ''),
    styles: [...(n.cssStyles ?? [])],
    dir: n.isGroup ? n.dir : undefined,
  };
}

const noteOf = (n: NodeV12): StateSnapshot['notes'][number] => ({
  target: n.id.replace(/----note-\d+$/, ''),
  side: n.position === 'left of' ? 'left' : 'right',
  text: v12DecodeEntities(n.label ?? ''),
});

const regionOf = (n: NodeV12, id: (raw: string) => string): StateSnapshot['regions'][number] => ({
  id: id(n.id),
  parent: id(n.parentId ?? ''),
  dir: n.dir ?? 'TB',
});

const isDivider = (n: NodeV12): boolean => Boolean(n.isGroup && n.shape === 'divider');

function pushStateNode(snap: StateSnapshot, n: NodeV12, id: (raw: string) => string): void {
  if (n.shape === 'noteGroup') return;
  if (n.shape === 'note') {
    snap.notes.push(noteOf(n));
    return;
  }
  if (isDivider(n)) {
    snap.regions.push(regionOf(n, id));
    return;
  }
  snap.states.push(stateOf(n, id));
}

const transitionsOf = (
  edges: readonly EdgeV12[],
  id: (raw: string) => string
): StateSnapshot['transitions'] =>
  edges
    .filter((e) => e.classes === 'transition')
    .map((e) => ({
      from: id(e.start),
      to: id(e.end),
      label: v12DecodeEntities(e.label ?? ''),
    }));

export function stateV12Snapshot(dbValue: unknown): StateSnapshot {
  const db = dbValue as StateDbV12;
  const data = db.getData();
  const id = regionNames(data.nodes);
  const snap: StateSnapshot = {
    direction: data.direction,
    accTitle: v12DecodeEntities(db.getAccTitle()),
    accDescr: v12DecodeEntities(db.getAccDescription()),
    states: [],
    regions: [],
    transitions: transitionsOf(data.edges, id),
    notes: [],
    classes: [...db.getClasses().values()].map((c) => ({
      id: c.id,
      styles: [...c.styles],
      textStyles: [...c.textStyles],
    })),
    links: [...db.getLinks().entries()].map(([k, v]) => [k.id, unquote(v.url), unquote(v.tooltip)]),
  };
  for (const n of data.nodes) pushStateNode(snap, n, id);
  return snap;
}
