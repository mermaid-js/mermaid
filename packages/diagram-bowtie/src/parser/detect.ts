import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const HEADER = /^\s*bowtie-beta(?![\w-])/;

export function detectBowtie(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return firstPartyDetects(src, diagramStart(src, pre), pre)((text) => HEADER.test(text));
}
