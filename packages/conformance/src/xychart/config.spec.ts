/**
 * #513: the `xyChart` config section against v12 12.2.0. The plugin id is the type's, `xychart`;
 * v12's section is `xyChart`, so the plugin names it as its `configSection` (wardley's
 * `wardley-beta` precedent, #497), and `configDefaults`, front matter, `%%{init}` and
 * `initialize()` all land in `xyChart`, which the layout reads. The generated defaults are
 * v12's `defaultConfig.xyChart`, without the `"$ref"` key 12.2.0 leaks into each axis. v12's
 * DB read the section from every source but an init `config` key, which v12 put under the
 * detected type (`xychart`), where nothing read it; v13 gives it to `xyChart` (as wardley).
 * v12's values are literals, printed once from 12.2.0 (D863, #1614). Value checks
 * (`XYCHART_CONFIG_INVALID`) are gated by `packages/mermaid/src/xychart.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { xychart } from '@mermaid-js/diagram-xychart';
import { firstPartyFacets } from '@mermaid-js/language-service';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const BODY = 'xychart\n  bar [1, 2]\n';
const SECTION = { width: 400, showDataLabel: true, xAxis: { labelRotation: 30 } };
const json = JSON.stringify(SECTION);

/**
 * Each source a document or site can set the section from, as site config and text, with
 * `[width, showDataLabel, xAxis.labelRotation]` of the chart config 12.2.0's DB returned for it
 * (`getChartConfig()` after `mermaidAPI.parse`, which applies front matter and directives first,
 * as `render()` does).
 */
const SOURCES: readonly (readonly [
  string,
  Record<string, unknown>,
  string,
  readonly [number, boolean, number],
])[] = [
  ['initialize()', { xyChart: SECTION }, BODY, [400, true, 30]],
  [
    'front matter',
    {},
    `---\nconfig:\n  xyChart:\n    width: 400\n    showDataLabel: true\n    xAxis:\n      labelRotation: 30\n---\n${BODY}`,
    [400, true, 30],
  ],
  ['%%{init} section', {}, `%%{init: {"xyChart": ${json}}}%%\n${BODY}`, [400, true, 30]],
  ['%%{init} config key', {}, `%%{init: {"config": ${json}}}%%\n${BODY}`, [700, false, 0]],
];

type Section = Record<string, unknown>;

/** v12 12.2.0's axis defaults, with the `"$ref"` key it leaks into each axis. */
const V12_AXIS: Section = {
  $ref: '#/$defs/XYChartAxisConfig',
  showLabel: true,
  labelFontSize: 14,
  labelPadding: 5,
  showTitle: true,
  titleFontSize: 16,
  titlePadding: 5,
  showTick: true,
  tickLength: 5,
  tickWidth: 2,
  showAxisLine: true,
  axisLineWidth: 2,
  labelRotation: 0,
};

/**
 * v12 12.2.0's `defaultConfig.xyChart` (`mermaidAPI.getConfig().xyChart` after `reset()`), which
 * is also what its DB's `getChartConfig()` returned for `BODY` with no config.
 */
const V12_DEFAULTS: Section = {
  useMaxWidth: true,
  width: 700,
  height: 500,
  titleFontSize: 20,
  titlePadding: 10,
  showDataLabel: false,
  showDataLabelOutsideBar: false,
  showTitle: true,
  showLegend: true,
  legendFontSize: 14,
  legendPadding: 10,
  xAxis: V12_AXIS,
  yAxis: V12_AXIS,
  chartOrientation: 'vertical',
  plotReservedSpacePercent: 50,
};

/** `section` without 12.2.0's leaked `"$ref"` axis key. */
const withoutRef = (section: Section): Section =>
  Object.fromEntries(
    Object.entries(section).map(([k, v]) => {
      if (!v || typeof v !== 'object') return [k, v];
      const { $ref: _, ...rest } = v as Section;
      return [k, rest];
    })
  );

/** The `xyChart` section v13's layout is handed for `text` under `site` config. */
async function v13Config(site: Section, text: string): Promise<Section> {
  let seen: Section | undefined;
  const spy = {
    ...xychart,
    layout: (...args: Parameters<typeof xychart.layout>) => {
      seen = { ...(args[1].config.xyChart as Section) };
      return xychart.layout(...args);
    },
  };
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  await m.registerExternalDiagrams([spy], { lazyLoad: false, replace: true });
  await m.render('cfg', text);
  if (!seen) throw new Error('the layout was not called');
  return seen;
}

describe('the xyChart config section against v12 12.2.0 (#513)', () => {
  it('names one section in the plugin, the manifest, the facet row and the schema', () => {
    const at = (path: string) => new URL(`../../../${path}`, import.meta.url);
    const pkg = JSON.parse(readFileSync(at('diagram-xychart/package.json'), 'utf8')) as {
      mermaid: { id: string; section: string };
    };
    const schema = readFileSync(at('core/schema/config.schema.yaml'), 'utf8');
    expect([xychart.id, xychart.configSection]).toEqual(['xychart', 'xyChart']);
    expect(pkg.mermaid).toMatchObject({ id: xychart.id, section: xychart.configSection });
    expect(firstPartyFacets.find((e) => e.type === 'xychart')?.section).toBe(xychart.configSection);
    expect(schema).toContain(`\n  ${xychart.configSection}:\n    $ref: '#/$defs/XYChartConfig'\n`);
  });

  it('the generated defaults are v12’s defaultConfig.xyChart, but for the leaked "$ref"', async () => {
    expect((V12_DEFAULTS.xAxis as Section).$ref).toBe('#/$defs/XYChartAxisConfig');
    expect(xychart.configDefaults).toEqual(withoutRef(V12_DEFAULTS));
    expect(await v13Config({}, BODY)).toEqual(xychart.configDefaults);
  });

  it('v12 took the section from every source but an init `config` key', () => {
    const defaults = [
      V12_DEFAULTS.width,
      V12_DEFAULTS.showDataLabel,
      (V12_DEFAULTS.xAxis as Section).labelRotation,
    ];
    expect(SOURCES.map(([, , , v12]) => v12)).toEqual([
      [SECTION.width, SECTION.showDataLabel, SECTION.xAxis.labelRotation],
      [SECTION.width, SECTION.showDataLabel, SECTION.xAxis.labelRotation],
      [SECTION.width, SECTION.showDataLabel, SECTION.xAxis.labelRotation],
      defaults,
    ]);
  });

  it.each(SOURCES.map(([label, site, text, v12]) => [label, site, text, v12]))(
    '%s: reaches the layout under xyChart',
    async (label, site, text, v12) => {
      const c = await v13Config(site, text);
      expect(c).toMatchObject({ width: 400, showDataLabel: true, xAxis: { labelRotation: 30 } });
      expect(c.height).toBe(500);
      // Where v12 read the section, v13 hands the layout what v12's DB returned.
      if (label !== '%%{init} config key')
        expect([c.width, c.showDataLabel, (c.xAxis as Section).labelRotation]).toEqual(v12);
    }
  );
});
