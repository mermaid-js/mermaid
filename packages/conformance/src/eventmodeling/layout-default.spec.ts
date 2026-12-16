import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MermaidConfig } from 'mermaid';
import { REPO_ROOT } from '../index.ts';
import { deterministicApi } from '../render-api.ts';

// D949 (#9358): an event model is laid out by the swimlane layout unless a `layout` names
// `staggered`, through `createMermaid().render()`, with v12's precedence for `layout`: diagram
// text, then `initialize()`, then the diagram's default, then the global one.

const BODY = readFileSync(
  join(REPO_ROOT, 'e2e/diagrams/eventmodeling/pr-check/state-change-pattern.mmd'),
  'utf8'
).replace(/^---\n[\s\S]*?\n---\n/, '');

const withFrontMatter = (layout: string): string =>
  `---\nconfig:\n  layout: ${layout}\n---\n${BODY}`;

/** Which layout drew it: the swimlane layout turns its lane labels, `staggered` does not. */
async function drawnWith(text: string, init: MermaidConfig = {}): Promise<string> {
  const { svg, warnings } = await deterministicApi(init).render('mermaid-0', text);
  expect(warnings).toEqual([]);
  const turned = (svg.match(/<text data-id="lane:\d+"[^>]*transform="rotate\(-90,/g) ?? []).length;
  const lanes = (svg.match(/<g class="em-swimlane"/g) ?? []).length;
  expect(lanes).toBeGreaterThan(0);
  if (turned === lanes) return 'swimlane';
  expect(turned).toBe(0);
  return 'staggered';
}

describe('the event modeling layout through render() (D949, #9358)', () => {
  it('is swimlane when no layout is given', async () => {
    expect(await drawnWith(BODY)).toBe('swimlane');
  });

  it('is staggered when the diagram text or initialize() asks for it', async () => {
    expect(await drawnWith(withFrontMatter('staggered'))).toBe('staggered');
    expect(await drawnWith(BODY, { layout: 'staggered' })).toBe('staggered');
    expect(await drawnWith(BODY, { eventmodeling: { layout: 'staggered' } })).toBe('staggered');
  });

  it('is swimlane for a layout event modeling has no use for, without a warning', async () => {
    expect(await drawnWith(withFrontMatter('elk'))).toBe('swimlane');
    expect(await drawnWith(BODY, { layout: 'layered' })).toBe('swimlane');
  });

  it('lets the diagram text win over initialize()', async () => {
    expect(await drawnWith(withFrontMatter('swimlane'), { layout: 'staggered' })).toBe('swimlane');
    expect(await drawnWith(withFrontMatter('staggered'), { layout: 'swimlane' })).toBe('staggered');
  });
});
