/**
 * Extended YAML subset reader for `@mermaid-js/diagram-json` (D871).
 * Imports no rendering/layout/theme code, so `./language` can share it under R-LANG-8.
 */
export { isYamlMap, MAX_YAML_DEPTH, parseYamlDocument } from './reader.ts';
export type {
  YamlAliasNode,
  YamlMap,
  YamlMapNode,
  YamlNode,
  YamlOptions,
  YamlPair,
  YamlResult,
  YamlScalarNode,
  YamlScalarStyle,
  YamlSeqNode,
  YamlTreeOptions,
  YamlTreeResult,
  YamlValue,
} from './nodes.ts';
