import { beforeEach, describe, expect, it } from 'vitest';
import * as configApi from '../../config.js';
import mermaid from '../../mermaid.js';

const DIAGRAM = `journey
  title My working day
  section Go to work
    Make tea: 5: Me, Cat
  section Go home
    Sit down: 3: Me
`;

/** The fill of each actor circle in the legend (drawn at `cx` 20), in order. */
const actorFills = (svg: string): string[] => {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return [...doc.querySelectorAll('circle[cx="20"]')].map((c) => c.getAttribute('fill') ?? '');
};

/** The fill of each section box, in order. */
const sectionFills = (svg: string): string[] => {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return [...doc.querySelectorAll('rect.journey-section')].map((r) => r.getAttribute('fill') ?? '');
};

describe('journey colour lists', () => {
  beforeEach(() => {
    configApi.saveConfigFromInitialize({});
    configApi.setSiteConfig({});
    configApi.reset();
  });

  it('uses the default colours when none are set', async () => {
    mermaid.initialize({});
    const { svg } = await mermaid.render('journey-defaults', DIAGRAM);
    expect(actorFills(svg)).toEqual(['#8FBC8F', '#7CFC00']);
    expect(sectionFills(svg)).toEqual(['#191970', '#8B008B']);
  });

  it('replaces the default lists with the lists passed to initialize', async () => {
    mermaid.initialize({
      journey: {
        actorColours: ['#ff0000', '#00ff00'],
        sectionFills: ['#0000ff'],
        sectionColours: ['#000000'],
      },
    });
    expect(configApi.getConfig().journey?.actorColours).toEqual(['#ff0000', '#00ff00']);
    expect(configApi.getConfig().journey?.sectionFills).toEqual(['#0000ff']);
    expect(configApi.getConfig().journey?.sectionColours).toEqual(['#000000']);

    const { svg } = await mermaid.render('journey-custom', DIAGRAM);
    expect(actorFills(svg)).toEqual(['#ff0000', '#00ff00']);
    expect(sectionFills(svg)).toEqual(['#0000ff', '#0000ff']);
  });
});
