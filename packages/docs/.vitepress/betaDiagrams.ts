/**
 * Syntax pages for diagrams whose keyword must end in `-beta`.
 * `betaDiagrams.spec.ts` checks this list against each page's beta notice.
 */
export const betaSyntaxPages = new Set([
  'architecture',
  'cynefin',
  'orgchart',
  'radar',
  'railroad',
  'swimlanes',
  'treeView',
  'usecase',
  'venn',
  'wardley',
]);

/** Syntax pages whose examples use the `-beta` keyword, although the plain keyword works too. */
export const optionalBetaKeywordPages = new Set(['ishikawa', 'treemap']);
