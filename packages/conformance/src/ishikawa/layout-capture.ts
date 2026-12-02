/**
 * What the ishikawa layout parity (`layout-parity.spec.ts`) compares with v12, for the capture
 * (`layout-capture.ts`, D863, #1615): what v12's own renderer drew for each source of the gate
 * corpus (`v12Drawn`, `v12-render.ts`: v12 under jsdom with a fixed text measure).
 *
 * The capture command renders with the `mermaid@12` instance that `v12-render.ts` imports under
 * jsdom, not the oracle's; the DOM is set up for each render and torn down after it, so the other
 * kinds of the capture parse without one.
 */
import type { LayoutCapture } from '../layout-capture.ts';
import { ishikawaGateCorpus } from './corpus.ts';
import { closeV12, v12Drawn, type V12Drawn } from './v12-render.ts';

/** v12's answer for a source: its drawing, or a rejection. */
export type IshikawaV12 = { accepted: false } | { accepted: true; drawn: V12Drawn };

export const layoutCapture = {
  runs: [{ items: ishikawaGateCorpus }],
  async v12(item) {
    try {
      const drawn = await v12Drawn(item.source);
      return drawn === undefined ? { accepted: false } : { accepted: true, drawn };
    } finally {
      await closeV12();
    }
  },
} satisfies LayoutCapture;
