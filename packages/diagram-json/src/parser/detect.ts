/**
 * JSON diagram detection (D793): the header `json` or `json-beta`, as a whole word, where the
 * diagram starts: after the front matter, with directives and `%%`
 * comments removed. A JSON document with no header is not detected: it starts with `{`, `[` or a
 * value.
 */
import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const HEADER = /^\s*json(?:-beta)?(?![\w-])/;

export function detectJson(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return firstPartyDetects(src, diagramStart(src, pre), pre)((text) => HEADER.test(text));
}
