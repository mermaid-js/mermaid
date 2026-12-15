/**
 * An excluded run that reaches the last day of the chart must be drawn, like any other run
 * (https://github.com/mermaid-js/mermaid/issues/5666).
 */
import { beforeAll, describe, expect } from 'vitest';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import { mermaidAPI } from '../../mermaidAPI.js';
import { jsdomIt } from '../../tests/util.js';

const CHART = `gantt
    dateFormat YYYY-MM-DD
    excludes saturday, sunday
    section Work
    Task A :a1, 2016-01-11, 2016-01-15
    Task B :b1, 2016-01-17, 2016-01-24`;

const excludeIds = (svg: string): string[] =>
  [...svg.matchAll(/id="[^"]*-exclude-(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);

describe('gantt excluded days at the end of the chart', () => {
  beforeAll(() => {
    addDiagrams();
  });

  jsdomIt('draws the excluded Saturday that is the last day of the chart', async () => {
    const { svg } = await mermaidAPI.render('gantt-last-saturday', CHART);
    const drawn = excludeIds(svg);

    expect(drawn).toContain('2016-01-16');
    expect(drawn).toContain('2016-01-23');
  });

  jsdomIt('still draws an excluded weekend in the middle of the chart', async () => {
    const { svg } = await mermaidAPI.render('gantt-middle-weekend', CHART);

    expect(excludeIds(svg)).toContain('2016-01-16');
  });
});
