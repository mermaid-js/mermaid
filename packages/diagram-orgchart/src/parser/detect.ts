import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

export function detectOrgChart(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return /^orgchart(?:-beta)?(?=\s|%%|$)/.test(src.slice(diagramStart(src, pre)));
}
