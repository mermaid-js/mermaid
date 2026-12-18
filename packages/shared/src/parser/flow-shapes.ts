// The v12 shape names the flow family's `@{ shape }` accepts (flowchart and agentflow), part of
// the `/parser/flow` family: both parsers check a name against the same table. The tables are
// frozen, as the parser kit's module state rule asks (`parser-kit-state.spec.ts`).
/**
 * v12.2's `shapesDefs`: each shape's short name first, then its aliases and internal aliases.
 * The renderer draws the first name of each group. Packed as lines so it gzips smaller.
 */
const GROUPS =
  'rect proc process rectangle squareRect note\n' +
  'rounded event roundedRect state\n' +
  'stadium terminal pill\n' +
  'fr-rect subprocess subproc framed-rectangle subroutine\n' +
  'cyl db database cylinder\n' +
  'circle circ\n' +
  'diam decision diamond question\n' +
  'hex hexagon prepare\n' +
  'lean-r lean-right in-out lean_right\n' +
  'lean-l lean-left out-in lean_left\n' +
  'trap-b priority trapezoid-bottom trapezoid\n' +
  'trap-t manual trapezoid-top inv-trapezoid inv_trapezoid\n' +
  'dbl-circ double-circle doublecircle\n' +
  'notch-rect card notched-rectangle\n' +
  'lin-rect lined-rectangle lined-process lin-proc shaded-process\n' +
  'sm-circ start small-circle stateStart\n' +
  'fr-circ stop framed-circle stateEnd\n' +
  'fork join forkJoin\n' +
  'hourglass collate\n' +
  'brace comment brace-l\n' +
  'bolt com-link lightning-bolt\n' +
  'doc document\n' +
  'delay half-rounded-rectangle\n' +
  'h-cyl das horizontal-cylinder\n' +
  'lin-cyl disk lined-cylinder\n' +
  'curv-trap curved-trapezoid display\n' +
  'div-rect div-proc divided-rectangle divided-process\n' +
  'tri extract triangle\n' +
  'win-pane internal-storage window-pane\n' +
  'f-circ junction filled-circle\n' +
  'notch-pent loop-limit notched-pentagon\n' +
  'flip-tri manual-file flipped-triangle\n' +
  'sl-rect manual-input sloped-rectangle\n' +
  'docs documents st-doc stacked-document\n' +
  'st-rect procs processes stacked-rectangle\n' +
  'bow-rect stored-data bow-tie-rectangle\n' +
  'cross-circ summary crossed-circle\n' +
  'tag-doc tagged-document\n' +
  'tag-rect tagged-rectangle tag-proc tagged-process\n' +
  'flag paper-tape\n' +
  'odd rect_left_inv_arrow\n' +
  'lin-doc lined-document\n' +
  'datastore data-store\n' +
  'folder directory';

export const SHAPE_GROUPS: readonly (readonly string[])[] = /* @__PURE__ */ Object.freeze(
  GROUPS.split('\n').map((line) => line.split(' '))
);

/** Undocumented shapes v12 accepts by name (`rendering-elements/shapes.ts`). */
const UNDOCUMENTED =
  'bucket console browser person bang cloud text brace-r braces choice composite rectWithTitle ' +
  'labelRect block_arrow collapsedGroup iconSquare iconCircle icon iconRounded imageSquare ' +
  'anchor kanbanItem mindmapCircle defaultMindmapNode classBox erBox requirementBox ' +
  'usecaseActor usecaseActorHollow usecaseActorAwesome usecaseActorIcon usecaseBusiness ' +
  'usecaseEllipse usecaseJsonTable bpmn-start bpmn-intermediate bpmn-boundary bpmn-end ' +
  'bpmn-gateway bpmn-activity bpmn-data bpmn-data-store bpmn-annotation';

/** Every shape name v12 accepts, aliases included: the groups, then the undocumented ones. */
export const FLOW_SHAPE_NAMES: readonly string[] = /* @__PURE__ */ Object.freeze([
  ...SHAPE_GROUPS.flat(),
  ...UNDOCUMENTED.split(' '),
]);

const KNOWN: Readonly<Record<string, boolean>> = /* @__PURE__ */ Object.freeze(
  Object.fromEntries(FLOW_SHAPE_NAMES.map((name) => [name, true]))
);

/** Whether `@{ shape: name }` names a shape v12 accepts. */
export function isValidShape(name: string): boolean {
  return Object.hasOwn(KNOWN, name);
}
