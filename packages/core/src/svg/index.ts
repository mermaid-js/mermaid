/**
 * SvgWriter, escaping and url/style/colour safety (DESIGN §7, §10).
 */
export type {
  AllowedAttr,
  AllowedTag,
  Attrs,
  AttrTypes,
  Brand,
  EmbeddedSvg,
  GradientAttr,
  GradientRef,
  GradientTag,
  Length,
  LinearGradient,
  LinkTarget,
  OutlinePaint,
  Paint,
  NumberPrecision,
  PathData,
  SafeColor,
  SafeFilter,
  SafeLength,
  SafeUrl,
  SafeValue,
  StopColor,
  StyleText,
  SvgGradient,
  SvgWarning,
  ThemeRef,
  ThemeStyleSheet,
  Transform,
  Warn,
} from './types.ts';
export { ALLOWED_ATTRS, ALLOWED_TAGS, SVG_NS } from './allowlist.ts';
export { esc, num } from './escape.ts';
export {
  checkedPathData,
  pathBuilder,
  rotate,
  scale,
  transforms,
  translate,
  type PathBuilder,
} from './path.ts';
export type { SvgMatch, SvgNode, SvgTree } from './tree.ts';
export {
  streamWriter,
  treeWriter,
  type LabelBox,
  type LabelLink,
  type LabelSpan,
  type OutlineDraw,
  type OutlineRole,
  type OutlineSink,
  type OutlineTag,
  type StreamSvgWriter,
  type SvgWriter,
  type TreeSvgWriter,
  type WriterOptions,
  writeFragment,
} from './writer.ts';
export {
  checkImageUrl,
  checkLinkTarget,
  checkUrl,
  isImageDataUrl,
  resolveSecurityLevel,
  type SecurityLevel,
  type UrlOptions,
} from './url.ts';
export {
  checkColor,
  checkCssColor,
  checkFilter,
  checkLength,
  checkStyle,
  joinStyle,
  px,
  styleScope,
  styleText,
  SMALL_CAPS_STYLE,
  ROUNDED_TOP_CLIP_STYLE,
  themeRef,
  themeStyleSheet,
  STYLE_PROPERTIES,
  type CheckedStyle,
} from './style.ts';
export { assertInert, embeddedSvg, inertProblem, type InertOptions } from './inert.ts';
export {
  iconCoordinate,
  iconGradientTransform,
  iconStopColor,
  iconStopOffset,
  MAX_ICON_STOPS,
  type IconGradient,
} from './icon-gradient.ts';
