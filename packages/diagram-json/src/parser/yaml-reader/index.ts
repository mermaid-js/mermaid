/**
 * Extended YAML subset reader for `@mermaid-js/diagram-json` (D871).
 * Imports only `@mermaid-js/core/parser-kit` and `@mermaid-js/core/preprocess` (R-LANG-8).
 */
export { isYamlMap, MAX_YAML_DEPTH } from '@mermaid-js/core/preprocess';
export { parseYamlDocument } from './reader.ts';
export type {
  YamlAliasNode,
  YamlMapNode,
  YamlNode,
  YamlPair,
  YamlScalarNode,
  YamlSeqNode,
  YamlTreeOptions,
  YamlTreeResult,
} from './nodes.ts';
