// What JSON text output cannot show (D82, R-ASCII-5): one `ASCII_DROPPED` warning per feature
// kind. Each names the AST ids of what it dropped, from the statements when the AST is given.
import type { AstNode } from '@mermaid-js/core/parser-kit';
import {
  droppedFeatures,
  statements,
  type AsciiDroppedWarning as Shared,
} from '@mermaid-js/shared/ascii';
import type { JsonModel } from '../model.ts';
import { fromRows } from './route.ts';

/** The feature kinds an `ASCII_DROPPED` warning names, in the order they are reported. */
export type AsciiDroppedFeature = 'style' | 'accessibility' | 'ports' | 'aliases';

/** One feature kind text output dropped (D82). */
export type AsciiDroppedWarning = Shared<AsciiDroppedFeature>;

export type AsciiWarning = AsciiDroppedWarning;

const WHAT: Record<AsciiDroppedFeature, string> = {
  style: 'colours and styles (style, classDef, class)',
  accessibility: 'accTitle and accDescr',
  ports: 'row ports in TB and BT (edges leave from the middle of the box)',
  aliases: 'alias edges (YAML *alias)',
};

// The statements behind each kind. `classDef`, `class` and `style` have no effect in text
// output (D842); the parser adds their nodes with #1525.
const STATEMENTS: Partial<Record<AsciiDroppedFeature, readonly string[]>> = {
  style: ['ClassDef', 'Class', 'Style'],
  accessibility: ['AccTitle', 'AccDescr'],
};

/**
 * The warnings for one drawing (D82). `edges` is whether the drawing has any edge: only then
 * does TB or BT lose its row ports, and the warning names the `direction` statement that took
 * effect (the last).
 */
export function asciiWarnings(
  model: JsonModel,
  edges: boolean,
  ast?: AstNode,
  droppedAliases: readonly string[] = [],
  partial?: readonly string[]
): AsciiWarning[] {
  const dropped = droppedFeatures(
    WHAT,
    partial ? { accessibility: ['AccTitle', 'AccDescr'] } : STATEMENTS
  );
  for (const id of partial ?? []) dropped.add('style', id);
  if (model.accTitle || model.accDescr) dropped.add('accessibility');
  if (edges && !fromRows(model.direction)) {
    const byType = new Map<string, string[]>();
    statements(ast, byType);
    dropped.add('ports', byType.get('Direction')?.at(-1));
  }
  for (const id of droppedAliases) dropped.add('aliases', id);
  return dropped.warnings(ast);
}
