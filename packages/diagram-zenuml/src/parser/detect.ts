/**
 * ZenUML diagram detection: `zenuml` as a whole word where the diagram starts (after front
 * matter, with directives and `%%` comments removed).
 */
import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const ZENUML_HEADER = /^\s*zenuml(?![\w-])/;

export function detectZenuml(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return firstPartyDetects(src, diagramStart(src, pre), pre)((text) => ZENUML_HEADER.test(text));
}
