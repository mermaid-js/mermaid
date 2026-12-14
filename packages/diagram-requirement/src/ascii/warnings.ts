// What requirement text output cannot show (D82, R-ASCII-5): one `ASCII_DROPPED` warning per
// feature kind, as ER's. Each names the AST ids of what it dropped: the boxes from the views,
// and the statements when the AST is given.
import { losesEmphasis, partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import { styleStatementIds } from '@mermaid-js/shared/ascii/styled-graph';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { requirementCurve, type RequirementPrepared } from '../layout/prepare.ts';
import type { RequirementModel } from '../model.ts';
import { droppedFeatures, styled } from '@mermaid-js/shared/ascii';
import type {
  AsciiDroppedWarning as SharedAsciiDroppedWarning,
  AsciiRouteWarning,
} from '@mermaid-js/shared/ascii';

/** The feature kinds an `ASCII_DROPPED` warning names, in the order they are reported. */
export type AsciiDroppedFeature = 'style' | 'curve' | 'emphasis' | 'accessibility';

/** One feature kind text output dropped (D82). */
export type AsciiDroppedWarning = SharedAsciiDroppedWarning<AsciiDroppedFeature>;

export type { AsciiRouteWarning };

export type AsciiWarning = AsciiDroppedWarning | AsciiRouteWarning;

const WHAT: Record<AsciiDroppedFeature, string> = {
  style: 'colours and styles (style, classDef, class)',
  curve: 'edge curves',
  emphasis: 'bold and italic text',
  accessibility: 'accTitle and accDescr',
};

// The statements behind each feature kind (`RequirementSimpleKind`).
const STATEMENTS: Partial<Record<AsciiDroppedFeature, readonly string[]>> = {
  style: ['Style', 'ClassDef', 'Class'],
  accessibility: ['AccTitle', 'AccDescr'],
};

/** The curves SVG draws with square corners, as text does. */
const SQUARE = new Set(['step', 'stepBefore', 'stepAfter']);

function collectStyles(
  prepared: RequirementPrepared,
  styledOutput: boolean,
  ast: AstNode | undefined,
  add: (feature: AsciiDroppedFeature, id?: string) => void
): void {
  const targets = [];
  const drops = styledOutput ? partiallyStyled : styled;
  for (const v of prepared.boxes) {
    if (drops(v.style, false)) {
      add('style', v.id);
      targets.push({ id: v.box.name, classes: v.classes });
    }
    if (v.lines.some((l) => losesEmphasis(l.label, styledOutput))) add('emphasis', v.id);
  }
  if (styledOutput) {
    styleStatementIds(targets, false, ast).forEach((id) => add('style', id));
  }
  for (const r of prepared.relations)
    if (losesEmphasis(r.label, styledOutput)) add('emphasis', r.id);
}

/**
 * The warnings for one drawing: the features without a text form, one per kind (D82). `ast`
 * adds the statements' ids (`style:1`, `classDef:1`, `accTitle:1`, …). `curve` is the
 * `requirement.curve` or `curve` the config sets: text lines are always square (pitfall 22).
 */
export function asciiWarnings(
  model: RequirementModel,
  prepared: RequirementPrepared,
  ast?: AstNode,
  curve?: string,
  styledOutput = false
): AsciiWarning[] {
  const dropped = droppedFeatures(
    styledOutput ? { ...WHAT, emphasis: 'label formatting' } : WHAT,
    styledOutput ? { ...STATEMENTS, style: [] } : STATEMENTS
  );
  const { add } = dropped;
  collectStyles(prepared, styledOutput, ast, add);
  if (curve !== undefined && !SQUARE.has(requirementCurve(curve))) add('curve');
  if (model.accTitle || model.accDescr) add('accessibility');
  return dropped.warnings(ast);
}
