/**
 * What the venn layout parity (`layout-parity.spec.ts`) compares with v12 over its corpus, for
 * the capture (`layout-capture.ts`, D863, #1615): v12's DB `getSubsetData()`, which the spec
 * lays out with venn.js as v12 did. Its generated table builds v12's subsets itself.
 */
import type { LayoutCapture } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { vennCases, vennCorpus } from './corpus.ts';
import type { V12Subset } from './v12-layout.ts';

/** v12's answer for a corpus source: its subsets as its DB stored them, or a rejection. */
export type VennV12 = { accepted: false } | { accepted: true; subsets: V12Subset[] };

/** The corpus the spec compares. */
export const vennLayoutCorpus = async (): Promise<CorpusItem[]> => [
  ...(await vennCorpus()),
  ...vennCases(),
];

export const layoutCapture = {
  runs: [{ items: vennLayoutCorpus }],
  async v12(item, oracle) {
    const v12 = await oracle.parse(item.source);
    if (!v12.accepted) return { accepted: false };
    const db = v12.db as { getSubsetData(): V12Subset[] };
    return { accepted: true, subsets: structuredClone(db.getSubsetData()) };
  },
} satisfies LayoutCapture;
