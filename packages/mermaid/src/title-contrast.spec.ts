/**
 * Base theme titles stay readable when primaryTextColor and the cluster fill are both light
 * (#9565): subgraph, namespace and Gantt titles, a styled subgraph fill, and an author titleColor.
 */
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseColor, type Rgba } from '@mermaid-js/core/theme';
import { createMermaid } from './index.ts';

const PALETTE = {
  theme: 'base',
  output: { cssVariables: false },
  themeVariables: { primaryColor: '#BB2528', primaryTextColor: '#fff', tertiaryColor: '#fff' },
};

const FLOW = `flowchart LR
  subgraph web[Web tier]
    A[Load balancer] --> B[App server]
  end`;

async function svg(text: string, config: object = PALETTE): Promise<string> {
  const m = createMermaid();
  m.initialize(config as never);
  return (await m.render('t9565', text, { now: Date.UTC(2024, 0, 10, 12) })).svg;
}

function fill(markup: string, re: RegExp): string {
  const found = re.exec(markup)?.[1];
  expect(found, String(re)).toBeDefined();
  return found!;
}

function ratio(a: string, b: string): number {
  return contrastRatio(parseColor(a) as Rgba, parseColor(b) as Rgba);
}

describe('base theme titles with a light primaryTextColor (#9565)', () => {
  it('draws a readable subgraph title on the cluster box', async () => {
    const out = await svg(FLOW);
    const title = fill(out, /<text class="cluster-label" fill="([^"]+)"/);
    const cluster = fill(out, /<rect [^>]*fill="([^"]+)" stroke="#d9d9d9"/);
    expect(ratio(title, cluster)).toBeGreaterThanOrEqual(4.5);
  });

  it('draws a readable class namespace title', async () => {
    const out = await svg(`classDiagram
  namespace Zoo {
    class Duck
  }`);
    expect(
      ratio(fill(out, /<text class="cluster-label" fill="([^"]+)"/), '#fff')
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('draws a readable Gantt title and section name on the page', async () => {
    const out = await svg(`gantt
  title A plan
  dateFormat YYYY-MM-DD
  section Design
    Sketch :a1, 2024-01-01, 3d`);
    expect(
      ratio(fill(out, /<text class="titleText" fill="([^"]+)"/), '#f4f4f4')
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      ratio(fill(out, /<text class="sectionTitle sectionTitle0"[^>]*fill="([^"]+)"/), '#f4f4f4')
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps an author titleColor on a styled subgraph only where it reads (R-THEME-12)', async () => {
    const authored = {
      ...PALETTE,
      themeVariables: { ...PALETTE.themeVariables, titleColor: '#123456' },
    };
    const title = async (style: string, config: object): Promise<string> =>
      fill(await svg(`${FLOW}\n  ${style}`, config), /<text class="cluster-label" fill="([^"]+)"/);
    expect(await title('style web fill:#222', PALETTE)).toBe('#ffffff');
    expect(await title('style web fill:#222', authored)).toBe('#ffffff');
    expect(await title('style web fill:#eee', authored)).toBe('#123456');
  });

  it('draws a readable title on a styled state composite', async () => {
    const out = await svg(`stateDiagram-v2
  state Group {
    [*] --> A
  }
  style Group fill:#fff`);
    const title = fill(out, /<text class="cluster-label" fill="([^"]+)"/);
    expect(ratio(title, '#fff')).toBeGreaterThanOrEqual(4.5);
  });
});
