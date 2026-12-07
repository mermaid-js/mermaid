// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// Mermaid cases for the TALA port: the `LayoutGraph` a fixture hands its layout, and the model
// `layout: tala` gives back, taken through the public seam (`createMermaid().render()`).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LayoutContext, LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import talaLayouts from '@mermaid-js/layout-tala';
import { talaEngineWith } from '@mermaid-js/layout-tala/adapter';
import type { TalaEngineOptions } from '@mermaid-js/layout-tala/adapter';
import { createMermaid } from 'mermaid';
import type { Warning } from 'mermaid';

const DIAGRAMS = join(import.meta.dirname, '..', '..', '..', '..', '..', 'e2e', 'diagrams');

/** One call of the TALA engine during a render. */
export interface Laid {
  readonly graph: LayoutGraph;
  readonly model: LayoutModel;
}

/** What a render with `layout: tala` gave. */
export interface TalaRender {
  readonly svg: string;
  readonly warnings: readonly Warning[];
  /** Empty when the fixture names another layout itself. */
  readonly laid: readonly Laid[];
}

/** The fixtures of a diagram type in the given tiers, as paths below `e2e/diagrams/<type>/`. */
export function fixturesOf(type: string, tiers: readonly string[]): string[] {
  const root = join(DIAGRAMS, type);
  return (readdirSync(root, { recursive: true }) as string[])
    .map((file) => file.split('\\').join('/'))
    .filter((file) => file.endsWith('.mmd') && tiers.some((tier) => file.startsWith(`${tier}/`)))
    .sort();
}

/** The source of a fixture. */
export function fixtureText(type: string, file: string): string {
  return readFileSync(join(DIAGRAMS, type, file), 'utf8');
}

/** Renders `text` with `tala` as the default layout and records each call of the engine. */
export async function renderWithTala(
  text: string,
  options?: TalaEngineOptions
): Promise<TalaRender> {
  const laid: Laid[] = [];
  const mermaid = createMermaid();
  mermaid.initialize({ layout: 'tala', deterministic: true });
  mermaid.registerLayoutLoaders(
    talaLayouts.map((entry) => ({
      ...entry,
      loader: async () => {
        const engine = options === undefined ? await entry.loader() : talaEngineWith(options);
        return (graph: LayoutGraph, ctx?: LayoutContext) => {
          const model = engine(graph, ctx);
          // A copy: a diagram may change the model after the engine returns it (architecture's
          // `honourSides` draws its edges again in place).
          laid.push({ graph, model: structuredClone(model) });
          return model;
        };
      },
    }))
  );
  const { svg, warnings } = await mermaid.render('d', text);
  return { svg, warnings, laid };
}
