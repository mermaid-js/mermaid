/**
 * Preprocess (DESIGN §4.1, D67): locate front matter and `%%{…}%%` directives without
 * rewriting the source. Everything returned is a range into the original text.
 */
export { preprocess } from './preprocess.ts';
export type { PreprocessResult } from './preprocess.ts';
export { diagramStart } from './diagram-start.ts';
export { detectText, firstPartyDetects } from './detect-text.ts';
export type { DetectTextOptions } from './detect-text.ts';
export type { FrontMatter } from './frontmatter.ts';
export { MAX_DIRECTIVE_DEPTH } from './directives.ts';
export type { Directive, DirectiveKind } from './directives.ts';
export { isYamlMap, MAX_YAML_DEPTH, parseYaml, YamlReader } from './yaml.ts';
export { yamlLabelRange } from './yaml-label.ts';
export {
  isSeqItem,
  isSpaceOrBreak,
  leading,
  splitKey,
  stripComment,
  trimBlanks,
} from './yaml-text.ts';
export type { YamlMap, YamlOptions, YamlResult, YamlValue } from './yaml.ts';
export type { YamlTreeOptions, YamlTreeResult } from './yaml.ts';
export type {
  YamlMapNode,
  YamlNode,
  YamlPair,
  YamlScalarNode,
  YamlScalarStyle,
  YamlSeqNode,
} from './yaml-nodes.ts';
