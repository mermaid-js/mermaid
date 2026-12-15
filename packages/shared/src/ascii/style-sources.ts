import type { AstNode } from '@mermaid-js/core/parser-kit';
import { checkStyle, type CheckedStyle } from '@mermaid-js/core/svg';
import type { StyleSource } from '../parser/document.ts';
import { droppedStyleKeys } from './styles.ts';

export type { StyleSource };

interface Statement extends AstNode {
  styleSource?: StyleSource;
}

interface Declaration {
  id: string;
  assignments?: string[];
  keys: string[];
}

function addTo<T>(table: Map<string, T[]>, key: string, value: T): void {
  const entries = table.get(key);
  if (entries) entries.push(value);
  else table.set(key, [value]);
}

interface SourceIndex {
  defs: Map<string, Declaration[]>;
  inline: Map<string, Declaration[]>;
  assignments: Map<string, Map<string, string>>;
}

function assignClasses(
  index: SourceIndex,
  target: string,
  names: readonly string[],
  id: string
): void {
  let assignments = index.assignments.get(target);
  if (!assignments) index.assignments.set(target, (assignments = new Map<string, string>()));
  for (const name of names) if (!assignments.has(name)) assignments.set(name, id);
}

function indexStatement(
  index: SourceIndex,
  node: Statement,
  definitions: 'append' | 'replace'
): void {
  if (!node.styleSource) return;
  const { targets = [], classes = [], declarations = [] } = node.styleSource;
  if (node.type === 'Class' || node.type === 'CssClass') {
    for (const target of targets) assignClasses(index, target, classes, node.id);
    return;
  }
  // Class grammar can leave several declarations in one token. checkStyle rejoins comma
  // fragments that belong to a function or font-family before it checks the properties (D706).
  const checked = checkStyle(declarations.flatMap((declaration) => declaration.split(',')));
  const keys = [
    ...Object.keys(checked.shape).map((key) => 'shape.' + key),
    ...Object.keys(checked.text).map((key) => 'text.' + key),
  ];
  const entry = { id: node.id, keys };
  if (node.type === 'Style') {
    for (const target of targets) addTo(index.inline, target, entry);
    return;
  }
  // Class diagrams also copy a definition into the matching nodes' inline styles at its source position.
  for (const target of targets) {
    const assigned = index.assignments.get(target);
    const assignments = classes.flatMap((name) => assigned?.get(name) ?? []);
    addTo(index.inline, target, { ...entry, assignments });
  }
  for (const name of classes) {
    if (definitions === 'replace') index.defs.set(name, [entry]);
    else addTo(index.defs, name, entry);
  }
}

function propertyOwners(
  index: SourceIndex,
  target: string,
  classes: readonly string[]
): Map<string, string[]> {
  const owners = new Map<string, string[]>();
  for (const name of classes) {
    const assignment = index.assignments.get(target)?.get(name);
    for (const def of index.defs.get(name) ?? []) {
      const ids = assignment ? [def.id, assignment] : [def.id];
      for (const key of def.keys) owners.set(key, ids);
    }
  }
  for (const own of index.inline.get(target) ?? []) {
    for (const key of own.keys) owners.set(key, [own.id, ...(own.assignments ?? [])]);
  }
  return owners;
}

/** Track checked properties through the same class and inline cascade as styleCache. */
export function styleSources(ast: AstNode | undefined, definitions: 'append' | 'replace') {
  const index: SourceIndex = { defs: new Map(), inline: new Map(), assignments: new Map() };
  function visit(node: AstNode): void {
    indexStatement(index, node, definitions);
    node.children?.forEach(visit);
  }
  if (ast) visit(ast);
  return (
    id: string,
    target: string,
    classes: readonly string[],
    checked: CheckedStyle,
    edge = false
  ): string[] => {
    const dropped = droppedStyleKeys(checked, edge);
    if (!dropped.length) return [];
    const owners = propertyOwners(index, target, classes);
    return [id, ...dropped.flatMap((key) => owners.get(key) ?? [])];
  };
}
