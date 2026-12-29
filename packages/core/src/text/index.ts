/**
 * Label layout and text measurers (DESIGN §5).
 */
export { Style, SMALLER, markMonotone, isMonotoneMeasurer } from './measurer.ts';
export type { FontKey, Measurer, StyleBits, VerticalMetrics } from './measurer.ts';
export { DEFAULT_FONT_FAMILY, REDUX_FONT_FAMILY, familyNames, resolveFontFamily } from './fonts.ts';
export { fontSizePx } from './font-size.ts';
export { tableMeasurer } from './table.ts';
export type { FontRange, FontTable, TableMeasurerOptions } from './font-tables.ts';
// `emphasisAt` and `markdownLines`: how a label's emphasis marks and markdown lines are read,
// for an extension that lays labels out itself (D695) and must read them as core does.
export { emphasisAt, layoutLabel, layoutLiteralLine, markdownLines } from './label.ts';
export type {
  BoxRun,
  LabelMarkup,
  LabelOptions,
  LabelRole,
  MeasuredLabel,
  Run,
  SourceLine,
} from './label.ts';
export { labelSource } from './label-source.ts';
export type { LabelConfig, LabelSource, LabelSourceOptions } from './label-source.ts';
export { decodeAttributeEntities, decodeEntities, entityAt } from './entities.ts';
export { inlineSpans } from './inline.ts';
export type {
  ImageLabelConfig,
  InlinePairProvider,
  InlinePatternProvider,
  InlineProvider,
  InlineRequest,
  InlineSpans,
  LabelBoxer,
  LabelBoxes,
  LabelHow,
  LabelRequest,
  LinkLabelConfig,
} from './inline.ts';
export type {
  InlineBox,
  LabelBox,
  LabelBoxSpan,
  LabelLink,
  LabelSpan,
  SvgFragment,
} from '../svg/writer.ts';
