// What ZenUML text output cannot show (D82, R-ASCII-5): one `ASCII_DROPPED` warning per feature
// kind and one `ASCII_SHAPE` warning for participant kinds without distinct text-box forms.
import type { Warning } from '@mermaid-js/core';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import {
  droppedFeatures,
  emphasised,
  type AsciiDroppedWarning as SharedAsciiDroppedWarning,
} from '@mermaid-js/shared/ascii';
import type { ZenumlLayout } from '../layout/index.ts';
import type { ZenumlModel, ZenumlParticipantKind } from '../model.ts';
import { symbolForm } from './symbols.ts';

/** Feature kinds an `ASCII_DROPPED` warning names, in reporting order. */
export type AsciiDroppedFeature = 'style' | 'emphasis' | 'accessibility';

/** One feature kind ZenUML text output dropped (D82). */
export type AsciiDroppedWarning = SharedAsciiDroppedWarning<AsciiDroppedFeature>;

/** Participant kinds drawn as plain square boxes because they have no distinct text form (D82). */
export interface AsciiShapeWarning extends Warning {
  readonly code: 'ASCII_SHAPE';
  readonly shapes: readonly string[];
  readonly astIds: readonly string[];
}

export type AsciiWarning = AsciiDroppedWarning | AsciiShapeWarning;

const WHAT: Readonly<Record<AsciiDroppedFeature, string>> = {
  style: 'colours (participant and group colours)',
  emphasis: 'bold and italic text',
  accessibility: 'accTitle and accDescr',
};

const STATEMENTS: Readonly<Partial<Record<AsciiDroppedFeature, readonly string[]>>> = {
  accessibility: ['ZenumlAccTitle', 'ZenumlAccDescr'],
};

type AddDropped = (feature: AsciiDroppedFeature, id?: string) => void;

interface LabelledEntry {
  readonly ast: string;
  readonly labelBox?: Parameters<typeof emphasised>[0];
}

function recordLabelEmphasis(items: readonly LabelledEntry[], add: AddDropped): void {
  for (const item of items) {
    if (emphasised(item.labelBox)) add('emphasis', item.ast);
  }
}

function recordParticipantEmphasis(layout: ZenumlLayout, add: AddDropped): void {
  for (const p of layout.participants) {
    if ([p.labelBox, p.stereotypeBox, p.badgeBox].some((box) => emphasised(box))) {
      add('emphasis', p.ast);
    }
  }
}

function recordFragmentEmphasis(layout: ZenumlLayout, add: AddDropped): void {
  for (const f of layout.fragments) {
    const boxes = [f.guardBox, ...f.sections.map((s) => s.labelBox)];
    if (boxes.some((box) => emphasised(box))) add('emphasis', f.ast);
  }
}

function collectEmphasis(layout: ZenumlLayout, add: AddDropped): void {
  recordParticipantEmphasis(layout, add);
  recordLabelEmphasis(layout.groups, add);
  recordLabelEmphasis(layout.messages, add);
  recordLabelEmphasis(layout.comments, add);
  recordFragmentEmphasis(layout, add);
  recordLabelEmphasis(layout.refs, add);
  recordLabelEmphasis(layout.dividers, add);
  if (emphasised(layout.title?.box)) add('emphasis');
}

function shapeWarning(
  model: ZenumlModel,
  shown: ReadonlySet<string>
): AsciiShapeWarning | undefined {
  const shapes: ZenumlParticipantKind[] = [];
  const astIds: string[] = [];
  for (const p of model.participants) {
    if (!shown.has(p.id) || symbolForm(p.kind) !== undefined) continue;
    if (!shapes.includes(p.kind)) shapes.push(p.kind);
    astIds.push(p.ast);
  }
  if (shapes.length === 0) return undefined;
  return {
    code: 'ASCII_SHAPE',
    shapes,
    astIds,
    message: `Text output draws these participant symbols as plain boxes: ${shapes.join(', ')}.`,
  };
}

function collectStyle(model: ZenumlModel, shown: ReadonlySet<string>, add: AddDropped): void {
  for (const p of model.participants) {
    if (shown.has(p.id) && p.color !== undefined) add('style', p.ast);
  }
  for (const g of model.groups) {
    if (g.color !== undefined) add('style', g.ast);
  }
}

function hasAccessibility(model: ZenumlModel): boolean {
  return Boolean(model.accTitle?.trim()) || Boolean(model.accDescr?.trim());
}

/** Collects `ASCII_DROPPED` and `ASCII_SHAPE` warnings for one text rendering of `model`. */
export function asciiWarnings(
  model: ZenumlModel,
  layout: ZenumlLayout,
  options: { readonly ast?: AstNode } = {}
): AsciiWarning[] {
  const shown = new Set(layout.participants.map((p) => p.id));
  const dropped = droppedFeatures(WHAT, STATEMENTS);

  collectStyle(model, shown, dropped.add);
  collectEmphasis(layout, dropped.add);
  if (hasAccessibility(model)) dropped.add('accessibility');

  const out: AsciiWarning[] = dropped.warnings(options.ast);
  const shape = shapeWarning(model, shown);
  if (shape) out.push(shape);
  return out;
}
