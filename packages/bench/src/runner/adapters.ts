/**
 * The only renderer-specific code in the runners (approaches harness `src/runner/adapters/*`).
 * Each adapter imports its renderer through `load`: from the URL the server publishes it under in
 * the browser, from its file in Node.
 */
import type { StageClock } from '@mermaid-js/core/timing';
import { findRender, svgOf } from '../pipeline.ts';
import type { RenderFn } from '../pipeline.ts';
import type { RendererId, Stage } from '../report.ts';
import type { RunnerOptions } from './protocol.ts';

export class PipelineMissing extends Error {
  override name = 'PipelineMissing';
}

export interface Adapter {
  init(options: RunnerOptions): Promise<void>;
  /** Returns an SVG string. `id` is unique per call. */
  render(source: string, id: string): Promise<string>;
  /** Stage time accumulated since the last call; absent for renderers without stage timing. */
  takeStages?(): Partial<Record<Stage, number>>;
}

const LIFTED = { maxTextSize: 10_000_000, maxEdges: 1_000_000 };

export type Loader = (id: RendererId) => Promise<Record<string, unknown>>;

export function adapterFor(id: RendererId, load: Loader): Adapter {
  let render: RenderFn | undefined;
  let acc: Partial<Record<Stage, number>> = {};
  return {
    async init({ liftLimits }) {
      const mod = await load(id);
      render = findRender(mod);
      if (!render) throw new PipelineMissing('mermaid exports no render()');
      const initialize = mod.initialize;
      if (liftLimits && typeof initialize === 'function') initialize(LIFTED);
      if (id === 'v13-stages') {
        const install = mod.installStageClock as (c: StageClock) => void;
        install({
          now: () => performance.now(),
          record: (stage, ms) => {
            acc[stage] = (acc[stage] ?? 0) + ms;
          },
        });
      }
    },
    async render(source, diagramId) {
      return svgOf(await render!(diagramId, source));
    },
    ...(id === 'v13-stages' && {
      takeStages() {
        const out = acc;
        acc = {};
        return out;
      },
    }),
  };
}
