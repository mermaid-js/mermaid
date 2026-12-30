import { describe, expect, it } from 'vitest';
import {
  CORE_DEFAULTS,
  resolveConfig,
  resolveSite,
  resolveText,
  type ConfigFragment,
  type ConfigInput,
  type ConfigWarning,
  type MermaidConfig,
} from './index.ts';
import { DEFAULT_FONT_FAMILY } from '../text/fonts.ts';

const flowchartDefaults = {
  flowchart: { nodeSpacing: 50, rankSpacing: 50, curve: 'basis', theme: 'redux-color' },
} satisfies MermaidConfig;

/** resolveConfig with the warnings collected, the way a render's `ctx.warn` would. */
function resolve(
  sources: {
    initialize?: MermaidConfig;
    frontMatter?: ConfigInput;
    directives?: ConfigInput[];
    pluginDefaults?: MermaidConfig;
  } = {}
) {
  const warnings: ConfigWarning[] = [];
  const config = resolveConfig(
    CORE_DEFAULTS,
    sources.initialize,
    sources.frontMatter,
    sources.directives,
    sources.pluginDefaults,
    { warn: (w) => warnings.push(w) }
  );
  return { config, warnings };
}

const codes = (warnings: ConfigWarning[]) => warnings.map((w) => `${w.code} ${w.path}`);

describe('resolveConfig precedence (mirrors v12 config.spec.ts)', () => {
  it('returns the defaults when nothing else is given', () => {
    const { config, warnings } = resolve();
    expect(config.theme).toBe('default');
    // No default since D620, so a diagram can tell "not set" from 16.
    expect(config.fontSize).toBeUndefined();
    expect('fontSize' in config).toBe(false);
    expect(config.securityLevel).toBe('strict');
    expect(warnings).toEqual([]);
  });

  it('applies initialize() over the defaults', () => {
    const { config } = resolve({ initialize: { fontFamily: 'foo-font', fontSize: 150 } });
    expect(config.fontFamily).toBe('foo-font');
    expect(config.fontSize).toBe(150);
  });

  it('merges defaults, initialize, front matter and directives in that order', () => {
    const { config } = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { fontSize: 10, wrap: false, flowchart: { nodeSpacing: 60 } },
      frontMatter: { fontSize: 11, flowchart: { rankSpacing: 70 } },
      directives: [{ fontSize: 12, flowchart: { curve: 'linear' } }, { fontSize: 13 }],
    });
    expect(config.fontSize).toBe(13);
    expect(config.wrap).toBe(false);
    expect(config.flowchart).toEqual({
      nodeSpacing: 60,
      rankSpacing: 70,
      curve: 'linear',
      theme: 'redux-color',
    });
  });

  it('keeps deep options that a partial override does not mention', () => {
    const { config } = resolve({
      pluginDefaults: flowchartDefaults,
      directives: [{ flowchart: { nodeSpacing: 75 } }],
    });
    expect(config.flowchart?.nodeSpacing).toBe(75);
    expect(config.flowchart?.rankSpacing).toBe(50);
  });

  it('combines nested initialize config and several directives (v12 getUserDefinedConfig)', () => {
    const { config } = resolve({
      initialize: { flowchart: { nodeSpacing: 50, rankSpacing: 100, curve: 'linear' } },
      directives: [
        { flowchart: { nodeSpacing: 75 }, fontSize: 12 },
        { flowchart: { curve: 'basis', nodeSpacing: 100 }, mindmap: { padding: 15 } },
      ],
    });
    expect(config.flowchart).toEqual({ nodeSpacing: 100, rankSpacing: 100, curve: 'basis' });
    expect(config.fontSize).toBe(12);
    expect(config.mindmap).toEqual({ padding: 15 });
  });

  it('does not let an undefined value override a set one', () => {
    const { config } = resolve({
      initialize: { layout: undefined },
      directives: [{ fontFamily: undefined }],
    });
    expect(config.layout).toBe('layered');
    expect(config.fontFamily).toBe(CORE_DEFAULTS.fontFamily);
  });

  it('copies a fontFamily set in diagram text into themeVariables, as v12 directives did', () => {
    const { config } = resolve({ frontMatter: { fontFamily: 'Courier' } });
    expect(config.themeVariables).toEqual({ fontFamily: 'Courier' });
  });
});

describe('v12 layout names', () => {
  it('accepts layout: dagre and elk from diagram text unchanged and without warnings', () => {
    for (const layout of ['dagre', 'elk']) {
      const { config, warnings } = resolve({ frontMatter: { layout } });
      expect(config.layout).toBe(layout);
      expect(warnings).toEqual([]);
    }
  });
});

describe('diagram-scoped theme and layout', () => {
  it('a diagram default beats the global default', () => {
    const { config } = resolve({ pluginDefaults: flowchartDefaults });
    expect(config.theme).toBe('redux-color');
  });

  it('a user setting at any layer beats the diagram default', () => {
    const { config } = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { theme: 'classic-dark' },
    });
    expect(config.theme).toBe('classic-dark');
  });

  it('a diagram-scoped value beats the global one within a layer', () => {
    const { config } = resolve({
      pluginDefaults: flowchartDefaults,
      frontMatter: { theme: 'classic-dark', flowchart: { theme: 'forest' } },
    });
    expect(config.theme).toBe('forest');
  });
});

describe('text over a host config (ADR-15)', () => {
  const sequence = { sequence: { mirrorActors: true, wrap: false } } satisfies MermaidConfig;
  const host = resolveConfig(CORE_DEFAULTS, undefined, {
    theme: 'classic-dark',
    layout: 'elk',
    sequence: { mirrorActors: false },
  });

  it('takes what the host config sets over the site, the text over both', () => {
    const site = resolveSite(CORE_DEFAULTS, undefined, sequence);
    const own = resolveText(site, { sequence: { wrap: true } }, [], { under: host });
    expect(own.sequence).toMatchObject({ mirrorActors: false, wrap: true });
    const back = resolveText(site, { sequence: { mirrorActors: true } }, [], { under: host });
    expect(back.sequence?.mirrorActors).toBe(true);
  });

  it('resolves theme and layout from the text and the site, not the host config', () => {
    const site = resolveSite(CORE_DEFAULTS, undefined, sequence);
    const config = resolveText(site, undefined, [], { under: host });
    expect(config.sequence?.mirrorActors).toBe(false);
    expect(config.theme).toBe(site.plain.theme);
    expect(config.layout).toBe(site.plain.layout);
  });
});

describe('look is removed (D153)', () => {
  const lookWarnings = (warnings: ConfigWarning[]) =>
    warnings.filter((w) => w.code === 'LOOK_REMOVED');

  it.each(['neo', 'handDrawn', 'classic', 'sketchy'])(
    'ignores front matter `look: %s` with one LOOK_REMOVED warning',
    (look) => {
      const { config, warnings } = resolve({
        pluginDefaults: flowchartDefaults,
        frontMatter: { look },
      });
      expect(config).not.toHaveProperty('look');
      expect(config.flowchart).not.toHaveProperty('look');
      expect(codes(warnings)).toEqual(['LOOK_REMOVED look']);
    }
  );

  it('warns once however many sources and sections set it', () => {
    const { config, warnings } = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { look: 'neo', class: { look: 'neo' } },
      frontMatter: { look: 'classic', flowchart: { look: 'handDrawn' } },
      directives: [{ look: 'neo' }, { flowchart: { look: 'classic' } }],
    });
    expect(lookWarnings(warnings)).toHaveLength(1);
    expect(warnings.map((w) => w.code)).not.toContain('CONFIG_UNKNOWN_KEY');
    expect(config).not.toHaveProperty('look');
    expect(config.flowchart).not.toHaveProperty('look');
    expect(config.class).not.toHaveProperty('look');
  });

  it('a section-only look still warns, naming its path', () => {
    const { warnings } = resolve({ frontMatter: { flowchart: { look: 'neo' } } });
    expect(codes(warnings)).toEqual(['LOOK_REMOVED flowchart.look']);
  });

  it('initialize({ look }) warns with source initialize', () => {
    const { warnings } = resolve({ initialize: { look: 'neo' } });
    expect(lookWarnings(warnings).map((w) => w.source)).toEqual(['initialize']);
  });

  it('a look carried by plugin defaults is dropped silently', () => {
    const { config, warnings } = resolve({
      pluginDefaults: { flowchart: { ...flowchartDefaults.flowchart, look: 'neo' } },
    });
    expect(config.flowchart).not.toHaveProperty('look');
    expect(warnings).toEqual([]);
  });
});

describe('secure and integrator-only keys', () => {
  it('ignores secure keys in directives (v12 secure-keys spec)', () => {
    const { config, warnings } = resolve({
      initialize: {
        fontFamily: 'foo-font',
        securityLevel: 'strict',
        fontSize: 12345,
        secure: ['fontSize'],
      },
      directives: [{ fontFamily: 'baf', fontSize: 54321, securityLevel: 'loose' }],
    });
    expect(config.fontFamily).toBe('baf');
    expect(config.fontSize).toBe(12345);
    expect(config.securityLevel).toBe('strict');
    expect(codes(warnings)).toEqual([
      'CONFIG_SECURE_KEY fontSize',
      'CONFIG_SECURE_KEY securityLevel',
    ]);
  });

  it('extending secure in initialize keeps the default secure keys', () => {
    const { config } = resolve({
      initialize: { secure: ['fontSize'] },
      frontMatter: { securityLevel: 'loose', maxTextSize: 1e9 },
    });
    expect(config.securityLevel).toBe('strict');
    expect(config.maxTextSize).toBe(50000);
    expect(config.secure).toContain('securityLevel');
    expect(config.secure).toContain('fontSize');
  });

  it('front matter cannot change integrator-only options, even with secure emptied', () => {
    const frontMatter = {
      secure: [],
      securityLevel: 'loose',
      maxTextSize: 1e9,
      maxEdges: 1e9,
      deterministic: false,
      idPrefix: 'evil',
      output: { cssVariables: false },
      limits: { maxNodes: 1e9 },
      linkSchemes: ['javascript'],
      imageLabels: true,
    };
    const { config, warnings } = resolve({
      initialize: { secure: [] },
      frontMatter,
      directives: [frontMatter],
    });
    expect(config.securityLevel).toBe('strict');
    expect(config.imageLabels).toBe(false);
    expect(config.maxTextSize).toBe(50000);
    expect(config.maxEdges).toBe(5000);
    expect(config.secure).toEqual(CORE_DEFAULTS.secure);
    for (const key of ['deterministic', 'idPrefix', 'output', 'limits', 'linkSchemes']) {
      expect(config).not.toHaveProperty(key);
    }
    expect(warnings.every((w) => w.code === 'CONFIG_SECURE_KEY')).toBe(true);
    expect(warnings).toHaveLength(2 * Object.keys(frontMatter).length);
  });

  it('the integrator can still set them through initialize', () => {
    const { config, warnings } = resolve({ initialize: { securityLevel: 'loose', maxEdges: 9 } });
    expect(config.securityLevel).toBe('loose');
    expect(config.maxEdges).toBe(9);
    expect(warnings).toEqual([]);
  });

  it('blocks aliased source, target and section keys when an alias or section is secured', () => {
    const htmlFragment = {
      id: 'html-labels',
      keys: { html: { labels: 0 as const } },
      defaults: { html: { labels: true } },
      aliases: [
        { from: 'htmlLabels', to: 'html.labels' },
        { from: 'flowchart.htmlLabels', to: 'html.labels' },
        { from: 'class.htmlLabels', to: 'html.labels' },
      ],
    };
    const handDrawnFragment = {
      id: 'hand-drawn',
      keys: { handDrawn: 0 as const },
      defaults: { handDrawn: false },
      aliases: [
        { from: 'look', when: 'handDrawn', to: 'handDrawn', value: true },
        { from: 'flowchart.look', when: 'handDrawn', to: 'handDrawn', value: true },
        { from: 'sequence.look', when: 'handDrawn', to: 'handDrawn', value: true },
      ],
    };
    const withFrags = (
      initialize: Record<string, unknown>,
      frontMatter?: ConfigInput,
      directives: ConfigInput[] = [],
      fragments: readonly (typeof htmlFragment | typeof handDrawnFragment)[] = [
        htmlFragment,
        handDrawnFragment,
      ]
    ) => {
      const warnings: ConfigWarning[] = [];
      const config = resolveConfig(
        CORE_DEFAULTS,
        initialize as MermaidConfig,
        frontMatter,
        directives,
        { flowchart: {} } as MermaidConfig,
        { fragments, section: 'flowchart', warn: (w) => warnings.push(w) }
      ) as Record<string, unknown>;
      return { config, warnings };
    };

    // Securing `htmlLabels` protects `html.labels` from every alias and direct key.
    for (const attempt of [
      { htmlLabels: true },
      { flowchart: { htmlLabels: true } },
      { class: { htmlLabels: true } },
      { html: { labels: true } },
    ]) {
      const fm = withFrags({ htmlLabels: false, secure: ['htmlLabels'] }, attempt);
      expect(fm.config.html, JSON.stringify(attempt)).toEqual({ labels: false });
      expect(
        fm.warnings.map((w) => w.code),
        JSON.stringify(attempt)
      ).toEqual(['CONFIG_SECURE_KEY']);
      const dir = withFrags({ htmlLabels: false, secure: ['htmlLabels'] }, undefined, [attempt]);
      expect(dir.config.html, JSON.stringify(attempt)).toEqual({ labels: false });
      expect(
        dir.warnings.map((w) => w.code),
        JSON.stringify(attempt)
      ).toEqual(['CONFIG_SECURE_KEY']);
    }

    // Securing a dotted alias source (`flowchart.htmlLabels`) also protects `html`.
    const dotted = withFrags(
      { htmlLabels: false, secure: ['flowchart.htmlLabels'] },
      { html: { labels: true } }
    );
    expect(dotted.config.html).toEqual({ labels: false });
    expect(codes(dotted.warnings)).toEqual(['CONFIG_SECURE_KEY html']);

    // Securing a section (`flowchart` / `sequence`) drops its aliased children before applyAliases.
    const secHtml = withFrags(
      { htmlLabels: false, secure: ['flowchart'] },
      { flowchart: { htmlLabels: true } }
    );
    expect(secHtml.config.html).toEqual({ labels: false });
    expect(codes(secHtml.warnings)).toEqual(['CONFIG_SECURE_KEY flowchart']);

    const secHandDrawn = withFrags({ secure: ['flowchart'] }, { flowchart: { look: 'handDrawn' } });
    expect(secHandDrawn.config.handDrawn).toBe(false);
    expect(codes(secHandDrawn.warnings)).toEqual(['CONFIG_SECURE_KEY flowchart']);

    // Securing `flowchart` without setting `flowchart.look` does not over-block other sections.
    const otherSection = withFrags({ secure: ['flowchart'] }, { sequence: { look: 'handDrawn' } });
    expect(otherSection.config.handDrawn).toBe(true);
    expect(otherSection.warnings).toEqual([]);

    // Setting an aliased key inside a secured section in `initialize()` locks its target too,
    // including conditional (`when`-gated) aliases regardless of value.
    const initInSecuredSection = withFrags(
      { flowchart: { htmlLabels: false }, secure: ['flowchart'] },
      { htmlLabels: true }
    );
    expect(initInSecuredSection.config.html).toEqual({ labels: false });
    expect(codes(initInSecuredSection.warnings)).toEqual(['CONFIG_SECURE_KEY html']);

    const initClassicInSecuredSection = withFrags(
      { flowchart: { look: 'classic' }, secure: ['flowchart'] },
      { handDrawn: true }
    );
    expect(initClassicInSecuredSection.config.handDrawn).toBe(false);
    expect(codes(initClassicInSecuredSection.warnings)).toEqual([
      'LOOK_REMOVED flowchart.look',
      'CONFIG_SECURE_KEY handDrawn',
    ]);

    const initHandDrawnInSecuredSection = withFrags(
      { flowchart: { look: 'handDrawn' }, secure: ['flowchart'] },
      { handDrawn: false }
    );
    expect(initHandDrawnInSecuredSection.config.handDrawn).toBe(true);
    expect(codes(initHandDrawnInSecuredSection.warnings)).toEqual(['CONFIG_SECURE_KEY handDrawn']);

    // Securing `look` blocks `look` (all values), `<section>.look: handDrawn`, and `handDrawn`.
    for (const attempt of [
      { look: 'handDrawn' },
      { look: 'classic' },
      { flowchart: { look: 'handDrawn' } },
      { handDrawn: true },
    ]) {
      const r = withFrags({ secure: ['look'] }, attempt);
      expect(r.config.handDrawn, JSON.stringify(attempt)).toBe(false);
      expect(
        r.warnings.map((w) => w.code),
        JSON.stringify(attempt)
      ).toEqual(['CONFIG_SECURE_KEY']);
    }

    // Chained aliases propagate transitively to the final target top-level key.
    const chainedWarnings: ConfigWarning[] = [];
    const chained = resolveConfig(
      CORE_DEFAULTS,
      { secure: ['legacyA'] } as MermaidConfig,
      { finalC: { on: true } },
      [],
      undefined,
      {
        fragments: [
          {
            id: 'chained',
            keys: { midB: { x: 0 }, finalC: { on: 0 } },
            defaults: { finalC: { on: false } },
            aliases: [
              { from: 'legacyA', to: 'midB.x' },
              { from: 'midB.x', to: 'finalC.on' },
            ],
          },
        ],
        warn: (w) => chainedWarnings.push(w),
      }
    ) as Record<string, unknown>;
    expect(chained.finalC).toEqual({ on: false });
    expect(codes(chainedWarnings)).toEqual(['CONFIG_SECURE_KEY finalC']);

    // Pollution keys alongside aliased keys (top-level and nested inside a section) never mutate prototypes.
    for (const raw of [
      '{"__proto__": {"polluted": 1}, "htmlLabels": false}',
      '{"flowchart": {"__proto__": {"polluted": 2}, "htmlLabels": false}}',
    ]) {
      const pollRes = withFrags({}, JSON.parse(raw) as ConfigInput);
      expect(pollRes.config.html).toEqual({ labels: false });
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }

    // Non-plain frontMatter / directives are ignored safely without throwing.
    const nullInput = withFrags({}, null as unknown as ConfigInput, [
      null as unknown as ConfigInput,
    ]);
    expect(nullInput.config.html).toEqual({ labels: true });
    expect(nullInput.warnings).toEqual([]);
  });

  it('blocks section-scoped appearance keys and fontFamily-to-themeVariables when secured', () => {
    const theme = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { theme: 'classic-dark', secure: ['theme'] },
      frontMatter: { flowchart: { theme: 'forest', curve: 'linear' } },
    });
    expect(theme.config.theme).toBe('classic-dark');
    expect(theme.config.flowchart?.curve).toBe('linear');
    expect(codes(theme.warnings)).toEqual(['CONFIG_SECURE_KEY flowchart.theme']);

    const layout = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { layout: 'layered', secure: ['layout'] },
      frontMatter: { flowchart: { layout: 'elk' } },
    });
    expect(layout.config.layout).toBe('layered');
    expect(codes(layout.warnings)).toEqual(['CONFIG_SECURE_KEY flowchart.layout']);

    const md = resolve({
      pluginDefaults: flowchartDefaults,
      initialize: { markdownAlwaysOn: false, secure: ['markdownAlwaysOn'] },
      frontMatter: { flowchart: { markdownAlwaysOn: true } },
    });
    expect(md.config.markdownAlwaysOn).toBe(false);
    expect(codes(md.warnings)).toEqual(['CONFIG_SECURE_KEY flowchart.markdownAlwaysOn']);

    const vars = resolve({
      initialize: { themeVariables: { fontFamily: 'Inter' }, secure: ['themeVariables'] },
      frontMatter: { fontFamily: 'Courier' },
    });
    expect(vars.config.themeVariables).toEqual({ fontFamily: 'Inter' });
  });

  it('propagates secure protection through object-valued chained aliases without over-blocking unset ones', () => {
    const fragments: ConfigFragment[] = [
      {
        id: 'obj-chained',
        keys: { mid: { x: 0, y: 0 }, final: { on: 0 }, other: { on: 0 } },
        defaults: { final: { on: true }, other: { on: false } },
        aliases: [
          { from: 'legacy', to: 'mid' },
          { from: 'mid.x', to: 'final.on' },
          { from: 'mid.y', to: 'other.on' },
        ],
      },
    ];
    const run = (initialize: Record<string, unknown>, frontMatter: ConfigInput) => {
      const warnings: ConfigWarning[] = [];
      const config = resolveConfig(
        CORE_DEFAULTS,
        initialize as MermaidConfig,
        frontMatter,
        [],
        undefined,
        { fragments, warn: (w) => warnings.push(w) }
      ) as Record<string, unknown>;
      return { config, warnings };
    };

    const moved = run(
      { legacy: { x: false }, secure: ['legacy'] },
      { final: { on: true }, other: { on: true } }
    );
    expect(moved.config.final).toEqual({ on: false });
    expect(moved.config.other).toEqual({ on: true });
    expect(codes(moved.warnings)).toEqual(['CONFIG_SECURE_KEY final']);

    const unset = run({ secure: ['legacy'] }, { mid: { x: false }, final: { on: false } });
    expect(unset.config.final).toEqual({ on: false });
    expect(codes(unset.warnings)).toEqual(['CONFIG_SECURE_KEY mid']);
  });

  it('keeps unrelated plugin layout/theme keys usable when global appearance keys are secured', () => {
    const customPlugin: ConfigFragment = {
      id: 'custom-plugin',
      keys: { customPlugin: { layout: 0, theme: 0 } },
      defaults: { customPlugin: { layout: 'grid', theme: 'plain' } },
    };
    const singleWarnings: ConfigWarning[] = [];
    const single = resolveConfig(
      CORE_DEFAULTS,
      { layout: 'layered', theme: 'classic-dark', secure: ['layout', 'theme'] } as MermaidConfig,
      { flowchart: { layout: 'elk' }, customPlugin: { layout: 'compact', theme: 'vivid' } },
      [],
      flowchartDefaults,
      { fragments: [customPlugin], warn: (w) => singleWarnings.push(w) }
    ) as Record<string, unknown>;
    expect(single.layout).toBe('layered');
    expect(single.customPlugin).toEqual({ layout: 'compact', theme: 'vivid' });
    expect(codes(singleWarnings)).toEqual(['CONFIG_SECURE_KEY flowchart.layout']);

    const chainedWarnings: ConfigWarning[] = [];
    const chained = resolveConfig(
      CORE_DEFAULTS,
      { layout: 'layered', secure: ['layout'] } as MermaidConfig,
      {
        swimlane: { layout: 'elk' },
        flowchart: { layout: 'elk' },
        customPlugin: { layout: 'compact' },
      },
      [],
      flowchartDefaults,
      {
        section: ['swimlane', 'flowchart'],
        fragments: [customPlugin],
        warn: (w) => chainedWarnings.push(w),
      }
    ) as Record<string, unknown>;
    expect(chained.layout).toBe('layered');
    expect(chained.customPlugin).toEqual({ layout: 'compact', theme: 'plain' });
    expect(codes(chainedWarnings)).toEqual([
      'CONFIG_SECURE_KEY swimlane.layout',
      'CONFIG_SECURE_KEY flowchart.layout',
    ]);
  });
});

describe('unknown, removed and not-yet-ported keys (R-CONF-2, R-CONF-5)', () => {
  it('warns about unknown keys in diagram text and drops them, without throwing', () => {
    const { config, warnings } = resolve({
      pluginDefaults: flowchartDefaults,
      frontMatter: { bogus: 1, flowchart: { nodeSpacing: 5, bogus: 2 } },
    });
    expect(codes(warnings)).toEqual([
      'CONFIG_UNKNOWN_KEY bogus',
      'CONFIG_UNKNOWN_KEY flowchart.bogus',
    ]);
    expect(warnings[0]).toMatchObject({ source: 'frontMatter' });
    expect(config).not.toHaveProperty('bogus');
    expect(config.flowchart).not.toHaveProperty('bogus');
    expect(config.flowchart?.nodeSpacing).toBe(5);
  });

  it('warns about unknown keys passed to initialize but keeps them', () => {
    const { config, warnings } = resolve({ initialize: { custom: 1 } as MermaidConfig });
    expect(codes(warnings)).toEqual(['CONFIG_UNKNOWN_KEY custom']);
    expect(config).toHaveProperty('custom', 1);
  });

  it('warns about removed keys from every source and drops them', () => {
    const { config, warnings } = resolve({
      initialize: { htmlLabels: false } as MermaidConfig,
      frontMatter: { flowchart: { htmlLabels: true } },
      directives: [{ dompurifyConfig: { ADD_TAGS: ['x'] } }],
    });
    expect(codes(warnings)).toEqual([
      'CONFIG_REMOVED_KEY htmlLabels',
      'CONFIG_REMOVED_KEY flowchart.htmlLabels',
      'CONFIG_REMOVED_KEY dompurifyConfig',
    ]);
    expect(warnings[0]?.message).toMatch(/htmlLabels.*removed.*SVG text/);
    expect(config).not.toHaveProperty('htmlLabels');
    expect(config).not.toHaveProperty('dompurifyConfig');
    expect(config.flowchart ?? {}).not.toHaveProperty('htmlLabels');
  });

  it('accepts keys of diagram types that are not ported yet, silently', () => {
    const { config, warnings } = resolve({
      frontMatter: { sequence: { mirrorActors: false }, gantt: { barHeight: 30 } },
      directives: [{ 'wardley-beta': { showGrid: true }, themeVariables: { pie1: '#ff0000' } }],
    });
    expect(warnings).toEqual([]);
    expect(config.sequence?.mirrorActors).toBe(false);
    expect(config.gantt?.barHeight).toBe(30);
    expect(config.themeVariables).toEqual({ pie1: '#ff0000' });
  });

  it('keeps palette theme variables, and unknown ones, as given (D152, R-CONF-5)', () => {
    const themeVariables = {
      borderColorArray: ['#ff0000', 'rgb(0, 128, 0)'],
      bkgColorArray: '#111111, #222222',
      cScale3: '#123456',
      notAVariable: '#ff0000',
    };
    const { config, warnings } = resolve({ frontMatter: { themeVariables } });
    expect(warnings).toEqual([]);
    expect(config.themeVariables).toEqual(themeVariables);
  });

  it("accepts a third-party plugin's own section", () => {
    const { config, warnings } = resolve({
      pluginDefaults: { customDiagram: { width: 1 } } as MermaidConfig,
      frontMatter: { customDiagram: { width: 2 } },
    });
    expect(warnings).toEqual([]);
    expect(config).toHaveProperty('customDiagram', { width: 2 });
  });
});

describe('diagram text is sanitised as in v12', () => {
  it('skips prototype-pollution keys', () => {
    const frontMatter = JSON.parse(
      '{"__proto__": {"polluted": 1}, "flowchart": {"__proto__": {"polluted": 2}, "constructor": {"prototype": {"polluted": 3}}}, "themeVariables": {"__proto__": {"polluted": 4}}}'
    ) as ConfigInput;
    const { config } = resolve({ frontMatter, initialize: frontMatter as MermaidConfig });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(config)).toBe(Object.prototype);
    expect(Object.hasOwn(config, '__proto__')).toBe(false);
    expect(Object.hasOwn(config.flowchart ?? {}, 'constructor')).toBe(false);
    expect(Object.hasOwn(config.themeVariables as object, '__proto__')).toBe(false);
  });

  it('drops markup and data URLs in string values', () => {
    const { config, warnings } = resolve({
      frontMatter: {
        fontFamily: '<script>alert(1)</script>',
        altFontFamily: 'url(data:image/svg+xml;base64,AAA)',
      },
    });
    expect(config.fontFamily).toBe(CORE_DEFAULTS.fontFamily);
    expect(config).not.toHaveProperty('altFontFamily');
    expect(codes(warnings)).toEqual([
      'CONFIG_UNSAFE_VALUE fontFamily',
      'CONFIG_UNSAFE_VALUE altFontFamily',
    ]);
  });

  it('warns that themeCSS was removed and names its replacement (#711)', () => {
    const { config, warnings } = resolve({
      directives: [{ themeCSS: '.node rect { fill: #ff0000 !important; }' }],
    });
    expect(config).not.toHaveProperty('themeCSS');
    expect(codes(warnings)).toEqual(['CONFIG_REMOVED_KEY themeCSS']);
    expect(warnings[0]?.message).toMatch(/themeCSS.*removed.*themeVariables/);
  });

  it('warns that journey.sectionFills was removed and names fillType0 to fillType7 (#1293, D708)', () => {
    const { config, warnings } = resolve({
      frontMatter: { journey: { sectionFills: ['#ff0000', '#00ff00'] } },
    });
    expect(codes(warnings)).toEqual(['CONFIG_REMOVED_KEY journey.sectionFills']);
    expect(warnings[0]?.message).toMatch(/journey\.sectionFills.*removed.*fillType<n>.*0 to 7/);
    expect(config.journey ?? {}).not.toHaveProperty('sectionFills');
  });

  it('warns that timeline.sectionFills was removed and names the cScale palettes (#1293, D708)', () => {
    const { config, warnings } = resolve({
      frontMatter: { timeline: { sectionFills: ['#ff0000', '#00ff00'] } },
    });
    expect(codes(warnings)).toEqual(['CONFIG_REMOVED_KEY timeline.sectionFills']);
    expect(warnings[0]?.message).toMatch(/timeline\.sectionFills.*removed.*cScale/);
    expect(config.timeline ?? {}).not.toHaveProperty('sectionFills');
  });

  it('warns that v12.4.0 layered.edgeRouting and layered.lineHops were removed and names their replacements (#9276)', () => {
    const { config, warnings } = resolve({
      frontMatter: {
        layered: { edgeRouting: 'curved', lineHops: true, bogus: 1 } as Record<string, unknown>,
      },
    });
    expect(codes(warnings)).toEqual([
      'CONFIG_REMOVED_KEY layered.edgeRouting',
      'CONFIG_REMOVED_KEY layered.lineHops',
      'CONFIG_UNKNOWN_KEY layered.bogus',
    ]);
    expect(warnings[0]?.message).toMatch(/layered\.edgeRouting.*removed.*flowchart\.curve/);
    expect(warnings[1]?.message).toMatch(/layered\.lineHops.*removed.*lineHops/);
    expect(config.layered ?? {}).not.toHaveProperty('edgeRouting');
    expect(config.layered ?? {}).not.toHaveProperty('lineHops');
  });

  it('blanks theme variables outside the v12 character set', () => {
    const { config, warnings } = resolve({
      directives: [
        {
          themeVariables: {
            primaryColor: '#fff',
            lineColor: 'red; x: url(evil)',
            secondaryColor: 'rgb(255, 0, 0); x: url(evil)',
            tertiaryColor: 'rgb(255 0 0 / 50%) extra',
            mainBkg: 'rgb(255 0 0 / 50%) foo(bar)',
            nodeBorder: 'foo, color(display-p3 1 0 0',
            clusterBkg: 'rgb(1 / 2',
            fontFamily: 'sans-serif',
            dropShadow: 'drop-shadow(2px 2px 0 red)',
          },
        },
      ],
    });
    expect(config.themeVariables).toEqual({
      primaryColor: '#fff',
      lineColor: '',
      secondaryColor: '',
      tertiaryColor: '',
      mainBkg: '',
      nodeBorder: '',
      clusterBkg: '',
      fontFamily: '',
      dropShadow: '',
    });
    expect(warnings).toEqual([]);
  });

  it('does not sanitise a nested themeVariables object outside the top level', () => {
    const { config, warnings } = resolve({
      pluginDefaults: { customDiagram: { themeVariables: {} } } as MermaidConfig,
      frontMatter: {
        customDiagram: { themeVariables: { primaryColor: 'color-mix(in srgb, red, blue)' } },
      },
    });
    expect(config).toHaveProperty(
      'customDiagram.themeVariables.primaryColor',
      'color-mix(in srgb, red, blue)'
    );
    expect(warnings).toEqual([]);
  });

  it('warns THEME_VARIABLE_DROPPED when diagram text blanks a colour function (#1442)', () => {
    const mix = 'color-mix(in srgb, red, blue)';
    const ld = 'light-dark(red, blue)';
    const front = resolve({ frontMatter: { themeVariables: { primaryColor: mix } } });
    expect(front.config.themeVariables).toEqual({ primaryColor: '' });
    expect(front.warnings).toEqual([
      {
        code: 'THEME_VARIABLE_DROPPED',
        path: 'themeVariables.primaryColor',
        source: 'frontMatter',
        message: `themeVariables.primaryColor value ${JSON.stringify(mix)} is not allowed and was dropped.`,
      },
    ]);

    const dir = resolve({ directives: [{ themeVariables: { primaryColor: ld } }] });
    expect(dir.config.themeVariables).toEqual({ primaryColor: '' });
    expect(dir.warnings).toEqual([
      {
        code: 'THEME_VARIABLE_DROPPED',
        path: 'themeVariables.primaryColor',
        source: 'directive',
        message: `themeVariables.primaryColor value ${JSON.stringify(ld)} is not allowed and was dropped.`,
      },
    ]);

    for (const value of [
      'color(display-p3 1 0 0)',
      'rgb(255 0 0 / 50%)',
      'lab(50% -20 30)',
      `#111, ${mix}`,
    ]) {
      const { config, warnings } = resolve({
        frontMatter: { themeVariables: { primaryColor: value } },
      });
      expect(config.themeVariables, value).toEqual({ primaryColor: '' });
      expect(codes(warnings), value).toEqual([
        'THEME_VARIABLE_DROPPED themeVariables.primaryColor',
      ]);
      expect(warnings[0]?.message, value).toContain(JSON.stringify(value));
    }

    const site = resolve({ initialize: { themeVariables: { primaryColor: mix, lineColor: ld } } });
    expect(site.config.themeVariables).toEqual({ primaryColor: mix, lineColor: ld });
    expect(site.warnings).toEqual([]);
  });

  it('replaces unbalanced CSS in font families', () => {
    const { config } = resolve({ frontMatter: { fontFamily: 'a } b {' } });
    expect(config.fontFamily).toBe('{ /* ERROR: Unbalanced CSS */ }');
  });
});

describe('the resolved config is frozen (R-ARCH-5)', () => {
  it('throws on mutation at any depth', () => {
    const { config } = resolve({ pluginDefaults: flowchartDefaults });
    const loose = config as unknown as {
      theme: string;
      added?: number;
      flowchart: { nodeSpacing: number };
      secure: string[];
    };
    expect(() => {
      loose.theme = 'classic-dark';
    }).toThrow(TypeError);
    expect(() => {
      loose.flowchart.nodeSpacing = 1;
    }).toThrow(TypeError);
    expect(() => loose.secure.push('x')).toThrow(TypeError);
    expect(() => {
      loose.added = 1;
    }).toThrow(TypeError);
  });

  it('does not share or modify its inputs', () => {
    const initialize: MermaidConfig = { flowchart: { nodeSpacing: 1 } };
    const directive = { fontFamily: 'Courier', flowchart: { rankSpacing: 2 } };
    const { config } = resolve({ initialize, directives: [directive] });
    expect(initialize).toEqual({ flowchart: { nodeSpacing: 1 } });
    expect(directive).toEqual({ fontFamily: 'Courier', flowchart: { rankSpacing: 2 } });
    expect(Object.isFrozen(initialize)).toBe(false);
    expect(config.flowchart).toEqual({ nodeSpacing: 1, rankSpacing: 2 });
  });

  it('the exported defaults are frozen too', () => {
    expect(Object.isFrozen(CORE_DEFAULTS)).toBe(true);
    expect(Object.isFrozen(CORE_DEFAULTS.secure)).toBe(true);
  });
});

describe('CORE_DEFAULTS', () => {
  it('are the v12.2.0 top-level defaults, with the default theme of D909, layered, 5,000 edges (D31) and the Arimo font stack (D895) as the new defaults (securityLevel stays strict per D854)', () => {
    // Read from mermaid@12.2.0's `mermaidAPI.defaultConfig` (objects and functions left out).
    const v12 = {
      theme: 'default',
      look: 'classic',
      handDrawnSeed: 0,
      layout: 'elk',
      maxTextSize: 50000,
      maxEdges: 500,
      darkMode: false,
      fontFamily: '"trebuchet ms", verdana, arial, sans-serif;',
      logLevel: 5,
      securityLevel: 'strict',
      startOnLoad: true,
      arrowMarkerAbsolute: false,
      secure: [
        'secure',
        'securityLevel',
        'startOnLoad',
        'maxTextSize',
        'suppressErrorRendering',
        'maxEdges',
      ],
      legacyMathML: false,
      forceLegacyMathML: false,
      deterministicIds: false,
      fontSize: 16,
      markdownAutoWrap: true,
      suppressErrorRendering: false,
    };
    expect(CORE_DEFAULTS).toEqual({
      ...v12,
      theme: 'default', // v13's own default theme (D909); v12's is now named classic
      layout: 'layered',
      lineHops: false, // new in v13, shared by every edge-drawing diagram (D537), off by default (D689)
      imageLabels: false, // new in v13 (D904): SVG <img> labels, integrator-only, off by default
      markdownAlwaysOn: false, // new in v13: every label read as markdown, off (D799)
      // Core's own swimlane engine: its section's defaults resolve in core (D533, D537).
      swimlane: {
        useMaxWidth: true,
        theme: 'default',
        layout: 'swimlane',
        lineHops: 'arc',
        ignoreCrossLaneEdges: true,
        optimizeRanksByCrossings: true,
        automaticLaneOrdering: false,
      },
      maxEdges: 5000,
      startOnLoad: false, // off by default on npm, on in CDN builds (D913)
      fontFamily: DEFAULT_FONT_FAMILY, // the one stack of every theme, no trailing `;` (D895)
      fontSize: undefined, // no default, so "not set" can be told from 16 (D620)
      look: undefined, // removed, no default (D153)
      handDrawnSeed: undefined, // the hand-drawn plugin's own key (D303)
    });
  });
});

describe('chained sections (D534) leave curve to each section (D761)', () => {
  const chained = (initialize: MermaidConfig, frontMatter: ConfigInput) =>
    resolveConfig(CORE_DEFAULTS, initialize, frontMatter, [], undefined, {
      section: ['swimlane', 'flowchart'],
    });

  it('keeps each section its own curve, from whichever source sets it', () => {
    const config = chained({ swimlane: { curve: 'basis' } }, { flowchart: { curve: 'linear' } });
    expect(config.swimlane?.curve).toBe('basis');
    expect(config.flowchart?.curve).toBe('linear');
    const unset = chained({}, { flowchart: { curve: 'linear' } });
    expect(unset.swimlane?.curve).toBeUndefined();
  });

  it('still chains the keys both sections have', () => {
    const config = chained(
      { swimlane: { useMaxWidth: false } },
      { flowchart: { theme: 'classic-dark' } }
    );
    expect(config.flowchart?.useMaxWidth).toBe(false);
    expect(config.swimlane?.theme).toBe('classic-dark');
  });
});

describe('null in grid.placements (D879)', () => {
  const placements = (c: unknown) => (c as { grid?: { placements?: unknown } }).grid?.placements;
  const gridFragment = {
    fragments: [{ id: 'layout-grid', keys: { grid: { placements: 'open' as const } } }],
  };

  it('turns a null coordinate of an entry into NaN, from text and from initialize()', () => {
    const fromText = resolveConfig(
      CORE_DEFAULTS,
      undefined,
      {
        grid: { placements: { A: { row: null, column: 1 }, B: [{ row: null }] } },
      } as ConfigInput,
      [],
      undefined,
      gridFragment
    );
    expect(placements(fromText)).toEqual({ A: { row: NaN, column: 1 }, B: [{ row: NaN }] });
    const fromSite = resolveConfig(
      CORE_DEFAULTS,
      {
        grid: { placements: { A: { row: null } } },
      } as unknown as MermaidConfig,
      undefined,
      [],
      undefined,
      gridFragment
    );
    expect(placements(fromSite)).toEqual({ A: { row: NaN } });
  });

  it('lets a null in text over an initialize() value through, for the engine to reject', () => {
    const config = resolveConfig(
      CORE_DEFAULTS,
      { grid: { placements: { A: { row: 1 } } } } as MermaidConfig,
      { grid: { placements: { A: { row: null } } } } as ConfigInput,
      [],
      undefined,
      gridFragment
    );
    expect(placements(config)).toEqual({ A: { row: NaN } });
  });

  it('still drops a null in plugin defaults, which no check reads', () => {
    const config = resolveConfig(CORE_DEFAULTS, undefined, undefined, [], {
      zed: { a: null, b: { c: null }, d: 1 },
    } as unknown as MermaidConfig);
    expect((config as Record<string, unknown>).zed).toEqual({ b: {}, d: 1 });
  });

  it('drops a null under a key whose name only looks like the path', () => {
    const config = resolveConfig(
      CORE_DEFAULTS,
      undefined,
      {
        'grid.placements.x': null,
        grid: { 'placements.x': null, placements: { A: null } },
      } as unknown as ConfigInput,
      [],
      undefined,
      gridFragment
    );
    expect(Object.keys(config)).not.toContain('grid.placements.x');
    expect((config as { grid?: unknown }).grid).toEqual({ placements: {} });
  });
});

describe('per-diagram markdownAlwaysOn plugin defaults (D927)', () => {
  const erPluginDefaults = { er: { markdownAlwaysOn: true } } as MermaidConfig;
  const flowPluginDefaults = { flowchart: { useMaxWidth: true } } as MermaidConfig;

  it('resolves to true when the diagram plugin defaults markdownAlwaysOn to true', () => {
    const config = resolveConfig(CORE_DEFAULTS, undefined, undefined, [], erPluginDefaults);
    expect(config.markdownAlwaysOn).toBe(true);
    expect(config.er?.markdownAlwaysOn).toBe(true);
  });

  it('stays false for a diagram whose plugin defaults do not set markdownAlwaysOn', () => {
    const config = resolveConfig(CORE_DEFAULTS, undefined, undefined, [], flowPluginDefaults);
    expect(config.markdownAlwaysOn).toBe(false);
  });

  it('lets top-level initialize({ markdownAlwaysOn: false }) override a plugin default of true', () => {
    const config = resolveConfig(
      CORE_DEFAULTS,
      { markdownAlwaysOn: false },
      undefined,
      [],
      erPluginDefaults
    );
    expect(config.markdownAlwaysOn).toBe(false);
    expect(config.er?.markdownAlwaysOn).toBe(false);
  });

  it('lets section-level initialize({ er: { markdownAlwaysOn: false } }) override a plugin default of true', () => {
    const config = resolveConfig(
      CORE_DEFAULTS,
      { er: { markdownAlwaysOn: false } },
      undefined,
      [],
      erPluginDefaults
    );
    expect(config.markdownAlwaysOn).toBe(false);
    expect(config.er?.markdownAlwaysOn).toBe(false);
  });

  it('gives section-level priority over top-level within initialize()', () => {
    const keepOn = resolveConfig(
      CORE_DEFAULTS,
      { markdownAlwaysOn: false, er: { markdownAlwaysOn: true } },
      undefined,
      [],
      erPluginDefaults
    );
    expect(keepOn.markdownAlwaysOn).toBe(true);

    const forceOff = resolveConfig(
      CORE_DEFAULTS,
      { markdownAlwaysOn: true, er: { markdownAlwaysOn: false } },
      undefined,
      [],
      erPluginDefaults
    );
    expect(forceOff.markdownAlwaysOn).toBe(false);
  });

  it('lets front matter and directives override plugin defaults and initialize()', () => {
    const fromFrontMatter = resolveConfig(
      CORE_DEFAULTS,
      { markdownAlwaysOn: true },
      { markdownAlwaysOn: false },
      [],
      erPluginDefaults
    );
    expect(fromFrontMatter.markdownAlwaysOn).toBe(false);

    const fromSectionFrontMatter = resolveConfig(
      CORE_DEFAULTS,
      undefined,
      { er: { markdownAlwaysOn: false } },
      [],
      erPluginDefaults
    );
    expect(fromSectionFrontMatter.markdownAlwaysOn).toBe(false);

    const directiveWins = resolveConfig(
      CORE_DEFAULTS,
      { markdownAlwaysOn: false },
      { er: { markdownAlwaysOn: false } },
      [{ er: { markdownAlwaysOn: true } }],
      erPluginDefaults
    );
    expect(directiveWins.markdownAlwaysOn).toBe(true);
  });
});
