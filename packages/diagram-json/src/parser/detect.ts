/**
 * JSON and YAML diagram detection (D793, D868): `json`/`json-beta` or `yaml`/`yaml-beta`, as a
 * whole word, where the diagram starts: after the front matter, with directives and `%%`
 * comments removed. A JSON or YAML document with no header is not detected.
 */
import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const JSON_HEADER = /^\s*json(?:-beta)?(?![\w-])/;
const YAML_HEADER = /^\s*yaml(?:-beta)?(?![\w-])/;

function detects(pattern: RegExp, src: string, pre: PreprocessResult): boolean {
  return firstPartyDetects(src, diagramStart(src, pre), pre)((text) => pattern.test(text));
}

export function detectJson(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return detects(JSON_HEADER, src, pre);
}

export function detectYaml(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return detects(YAML_HEADER, src, pre);
}
