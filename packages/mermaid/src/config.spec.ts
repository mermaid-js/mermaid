import * as configApi from './config.js';
import type { MermaidConfig } from './config.type.js';

describe('when working with site config', () => {
  beforeEach(() => {
    // Resets the site config to default config
    configApi.reset();
    configApi.setSiteConfig({});
  });
  it('should set site config and config properly', () => {
    const config_0 = { fontFamily: 'foo-font', fontSize: 150 };
    configApi.setSiteConfig(config_0);
    const config_1 = configApi.getSiteConfig();
    const config_2 = configApi.getConfig();
    expect(config_1.fontFamily).toEqual(config_0.fontFamily);
    expect(config_1.fontSize).toEqual(config_0.fontSize);
    expect(config_1).toEqual(config_2);
  });
  it('should respect secure keys when applying directives', () => {
    const config_0: MermaidConfig = {
      fontFamily: 'foo-font',
      securityLevel: 'strict', // can't be changed
      fontSize: 12345, // can't be changed
      secure: [...configApi.defaultConfig.secure!, 'fontSize'],
    };
    configApi.setSiteConfig(config_0);
    const directive: MermaidConfig = {
      fontFamily: 'baf',
      // fontSize and securityLevel shouldn't be changed
      fontSize: 54321,
      securityLevel: 'loose',
    };
    configApi.addDirective(directive);
    const cfg: MermaidConfig = configApi.getConfig();
    expect(cfg.fontFamily).toEqual(directive.fontFamily);
    expect(cfg.fontSize).toBe(config_0.fontSize);
    expect(cfg.securityLevel).toBe(config_0.securityLevel);
  });
  it('should allow setting partial options', () => {
    const defaultConfig = configApi.getConfig();

    configApi.setConfig({
      quadrantChart: {
        chartHeight: 600,
      },
    });

    const updatedConfig = configApi.getConfig();

    // deep options we didn't update should remain the same
    expect(defaultConfig.quadrantChart!.chartWidth).toEqual(
      updatedConfig.quadrantChart!.chartWidth
    );
  });
  it('should default swimlane layering options to true', () => {
    const config = configApi.getConfig();

    expect(config.swimlane?.ignoreCrossLaneEdges).toBe(true);
    expect(config.swimlane?.optimizeRanksByCrossings).toBe(true);
    expect(config.swimlane?.automaticLaneOrdering).toBe(false);
  });

  it('leaves ELK placement and alignment to the selected preset', () => {
    const config = configApi.getConfig();

    expect(config.elk?.nodePlacementStrategy).toBeUndefined();
    expect(config.elk?.nodePlacementAlignment).toBeUndefined();
  });

  it('should not force class diagram padding', () => {
    const config = configApi.getConfig();

    expect(config.class?.padding).toBeUndefined();
  });

  it('should retain railroad directives after sanitization', () => {
    configApi.saveConfigFromInitialize({});
    configApi.addDirective({
      railroad: {
        fontSize: 18,
        fontFamily: 'Courier New',
      },
    });

    const currentConfig = configApi.getConfig();
    expect(currentConfig.railroad?.fontSize).toBe(18);
    expect(currentConfig.railroad?.fontFamily).toBe('Courier New');
  });

  it('removes grid placement ids beginning with double underscores from directives', () => {
    configApi.addDirective({
      grid: {
        placements: {
          __start: { row: 1, column: 1 },
          start: { row: 1, column: 2 },
        },
      },
    });

    expect(configApi.getConfig().grid?.placements).toEqual({
      start: { row: 1, column: 2 },
    });
  });

  it('rounds layered edges by default and keeps a layered.edgeRouting directive', () => {
    configApi.reset();
    expect(configApi.getConfig().layered?.edgeRouting).toBe('rounded');
    expect(configApi.getConfig().flowchart?.curve).toBe('basis');

    for (const edgeRouting of ['curved', 'stepped', 'straight', 'rounded'] as const) {
      configApi.addDirective({ layered: { edgeRouting } });
      expect(configApi.getConfig().layered?.edgeRouting).toBe(edgeRouting);
    }
    configApi.reset();
  });

  it('should preserve themeCSS with child combinators during sanitization', () => {
    const directive: MermaidConfig = {
      themeCSS: 'g.node > rect { fill: red; }',
    };
    configApi.sanitize(directive);
    expect(directive.themeCSS).toBe('g.node > rect { fill: red; }');

    const unsafeDirective: MermaidConfig = {
      themeCSS: '<script>alert(1)</script>',
    };
    configApi.sanitize(unsafeDirective);
    expect(unsafeDirective.themeCSS).toBeUndefined();
  });
  it('should set reset config properly', () => {
    const config_0 = { fontFamily: 'foo-font', fontSize: 150 };
    configApi.setSiteConfig(config_0);
    const config_1 = { fontFamily: 'baf' };
    configApi.setConfig(config_1);
    const config_2 = configApi.getConfig();
    expect(config_2.fontFamily).toEqual(config_1.fontFamily);
    configApi.reset();
    const config_3 = configApi.getConfig();
    expect(config_3.fontFamily).toEqual(config_0.fontFamily);
    const config_4 = configApi.getSiteConfig();
    expect(config_4.fontFamily).toEqual(config_0.fontFamily);
  });
  it('should set global reset config properly', () => {
    const config_0 = { fontFamily: 'foo-font', fontSize: 150 };
    configApi.setSiteConfig(config_0);
    const config_1 = configApi.getSiteConfig();
    expect(config_1.fontFamily).toEqual(config_0.fontFamily);
    const config_2 = configApi.getConfig();
    expect(config_2.fontFamily).toEqual(config_0.fontFamily);
    configApi.setConfig({ altFontFamily: 'bar-font' });
    const config_3 = configApi.getConfig();
    expect(config_3.altFontFamily).toEqual('bar-font');
    configApi.reset();
    const config_4 = configApi.getConfig();
    expect(config_4.altFontFamily).toBeUndefined();
  });
});

describe('getUserDefinedConfig', () => {
  beforeEach(() => {
    configApi.reset();
  });

  it('should return empty object when no user config is defined', () => {
    const userConfig = configApi.getUserDefinedConfig();
    expect(userConfig).toEqual({});
  });

  it('should return config from initialize only', () => {
    const initConfig: MermaidConfig = { theme: 'dark', fontFamily: 'Arial' };
    configApi.saveConfigFromInitialize(initConfig);

    const userConfig = configApi.getUserDefinedConfig();
    expect(userConfig).toEqual(initConfig);
  });

  it('should return config from directives only', () => {
    const directive1: MermaidConfig = { layout: 'elk', fontSize: 14 };
    const directive2: MermaidConfig = { theme: 'forest' };

    configApi.addDirective(directive1);
    configApi.addDirective(directive2);

    expect(configApi.getUserDefinedConfig()).toMatchInlineSnapshot(`
      {
        "fontFamily": "Arial",
        "fontSize": 14,
        "layout": "elk",
        "theme": "forest",
      }
    `);
  });

  it('should combine initialize config and directives', () => {
    const initConfig: MermaidConfig = { theme: 'dark', fontFamily: 'Arial', layout: 'dagre' };
    const directive1: MermaidConfig = { layout: 'elk', fontSize: 14 };
    const directive2: MermaidConfig = { theme: 'forest' };

    configApi.saveConfigFromInitialize(initConfig);
    configApi.addDirective(directive1);
    configApi.addDirective(directive2);

    const userConfig = configApi.getUserDefinedConfig();
    expect(userConfig).toMatchInlineSnapshot(`
      {
        "fontFamily": "Arial",
        "fontSize": 14,
        "layout": "elk",
        "theme": "forest",
      }
    `);
  });

  it('should handle nested config objects properly', () => {
    const initConfig: MermaidConfig = {
      flowchart: { nodeSpacing: 50, rankSpacing: 100 },
      theme: 'default',
    };
    const directive: MermaidConfig = {
      flowchart: { nodeSpacing: 75, curve: 'basis' },
      mindmap: { padding: 20 },
    };

    configApi.saveConfigFromInitialize(initConfig);
    configApi.addDirective(directive);

    const userConfig = configApi.getUserDefinedConfig();
    expect(userConfig).toMatchInlineSnapshot(`
      {
        "flowchart": {
          "curve": "basis",
          "nodeSpacing": 75,
          "rankSpacing": 100,
        },
        "mindmap": {
          "padding": 20,
        },
        "theme": "default",
      }
    `);
  });

  it('should handle complex nested overrides', () => {
    const initConfig: MermaidConfig = {
      flowchart: {
        nodeSpacing: 50,
        rankSpacing: 100,
        curve: 'linear',
      },
      theme: 'default',
    };
    const directive1: MermaidConfig = {
      flowchart: {
        nodeSpacing: 75,
      },
      fontSize: 12,
    };
    const directive2: MermaidConfig = {
      flowchart: {
        curve: 'basis',
        nodeSpacing: 100,
      },
      mindmap: {
        padding: 15,
      },
    };

    configApi.saveConfigFromInitialize(initConfig);
    configApi.addDirective(directive1);
    configApi.addDirective(directive2);

    const userConfig = configApi.getUserDefinedConfig();
    expect(userConfig).toMatchInlineSnapshot(`
      {
        "flowchart": {
          "curve": "basis",
          "nodeSpacing": 100,
          "rankSpacing": 100,
        },
        "fontSize": 12,
        "mindmap": {
          "padding": 15,
        },
        "theme": "default",
      }
    `);
  });

  it('should return independent copies (not references)', () => {
    const initConfig: MermaidConfig = { theme: 'dark', flowchart: { nodeSpacing: 50 } };
    configApi.saveConfigFromInitialize(initConfig);

    const userConfig1 = configApi.getUserDefinedConfig();
    const userConfig2 = configApi.getUserDefinedConfig();

    userConfig1.theme = 'neutral';
    userConfig1.flowchart!.nodeSpacing = 999;

    expect(userConfig2).toMatchInlineSnapshot(`
      {
        "flowchart": {
          "nodeSpacing": 50,
        },
        "theme": "dark",
      }
    `);
  });

  it('should handle edge cases with undefined values', () => {
    const initConfig: MermaidConfig = { theme: 'dark', layout: undefined };
    const directive: MermaidConfig = { fontSize: 14, fontFamily: undefined };

    configApi.saveConfigFromInitialize(initConfig);
    configApi.addDirective(directive);

    expect(configApi.getUserDefinedConfig()).toMatchInlineSnapshot(`
      {
        "fontSize": 14,
        "layout": undefined,
        "theme": "dark",
      }
    `);
  });

  it('should retain config from initialize after reset', () => {
    const initConfig: MermaidConfig = { theme: 'dark' };
    const directive: MermaidConfig = { layout: 'elk' };

    configApi.saveConfigFromInitialize(initConfig);
    configApi.addDirective(directive);

    expect(configApi.getUserDefinedConfig()).toMatchInlineSnapshot(`
      {
        "layout": "elk",
        "theme": "dark",
      }
    `);

    configApi.reset();
  });
});

describe('getEffectiveHtmlLabels', () => {
  beforeEach(() => {
    configApi.reset();
  });

  it('should return true when root-level htmlLabels is true', () => {
    configApi.setSiteConfig({ htmlLabels: true });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(true);
  });

  it('should return false when root-level htmlLabels is false', () => {
    configApi.setSiteConfig({ htmlLabels: false });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(false);
  });

  it('should return true when flowchart.htmlLabels is true and root is not set', () => {
    configApi.setSiteConfig({ flowchart: { htmlLabels: true } });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(true);
  });

  it('should return false when flowchart.htmlLabels is false and root is not set', () => {
    configApi.setSiteConfig({ flowchart: { htmlLabels: false } });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(false);
  });

  it('should prioritize root-level htmlLabels over flowchart.htmlLabels', () => {
    configApi.setSiteConfig({
      htmlLabels: false,
      flowchart: { htmlLabels: true },
    });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(false);
  });

  it('should default to true when neither root nor flowchart htmlLabels is explicitly set', () => {
    configApi.setSiteConfig({});
    const config = configApi.getConfig();
    // flowchart.htmlLabels has a default of true in the schema
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(true);
  });

  it('should handle directives with flowchart.htmlLabels set to false', () => {
    configApi.setSiteConfig({});
    // Add a directive that sets flowchart.htmlLabels to false
    configApi.addDirective({ flowchart: { htmlLabels: false } });
    const config = configApi.getConfig();
    // Since flowchart.htmlLabels was explicitly set via directive, it should be false
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(false);
  });

  it('should handle directives with root htmlLabels taking precedence', () => {
    configApi.setSiteConfig({ flowchart: { htmlLabels: true } });
    configApi.addDirective({ htmlLabels: false });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(false);
  });

  it('should handle directives with root htmlLabels true overriding flowchart htmlLabels false', () => {
    configApi.setSiteConfig({ flowchart: { htmlLabels: false } });
    configApi.addDirective({ htmlLabels: true });
    const config = configApi.getConfig();
    expect(configApi.getEffectiveHtmlLabels(config)).toBe(true);
  });
});

describe('getConfig snapshot', () => {
  beforeEach(() => {
    configApi.setSiteConfig({});
    configApi.reset();
  });

  it('returns the same object until the config changes', () => {
    expect(configApi.getConfig()).toBe(configApi.getConfig());
  });

  it('returns a deeply frozen object', () => {
    const config = configApi.getConfig();
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.flowchart)).toBe(true);
    expect(Object.isFrozen(config.themeVariables)).toBe(true);
    expect(() => {
      (config.flowchart as { curve?: string }).curve = 'linear';
    }).toThrow(TypeError);
  });

  it('does not freeze the stored config', () => {
    configApi.getConfig();
    configApi.setConfig({ flowchart: { curve: 'linear' } });
    expect(configApi.getConfig().flowchart?.curve).toBe('linear');
  });

  it.each([
    ['setConfig', () => configApi.setConfig({ fontSize: 99 })],
    ['addDirective', () => configApi.addDirective({ fontSize: 99 })],
    ['setSiteConfig', () => configApi.setSiteConfig({ fontSize: 99 })],
    ['updateSiteConfig', () => configApi.updateSiteConfig({ fontSize: 99 })],
  ])('reflects %s', (_, update) => {
    const before = configApi.getConfig();
    update();
    const after = configApi.getConfig();
    expect(after).not.toBe(before);
    expect(after.fontSize).toBe(99);
  });

  it('gives the public API a mutable copy', () => {
    const copy = configApi.getConfigCopy();
    expect(copy).toEqual(configApi.getConfig());
    copy.flowchart!.curve = 'linear';
    expect(configApi.getConfig().flowchart?.curve).not.toBe('linear');
  });

  it('reflects reset', () => {
    configApi.addDirective({ fontSize: 99 });
    const before = configApi.getConfig();
    configApi.reset();
    expect(configApi.getConfig()).not.toBe(before);
    expect(configApi.getConfig().fontSize).toBe(configApi.defaultConfig.fontSize);
  });

  it.each([
    '{"__proto__":{"polluted":1}}',
    '{"constructor":{"prototype":{"polluted":1}}}',
    '{"flowchart":{"__proto__":{"polluted":1}}}',
    '{"prototype":{"polluted":1}}',
  ])('does not pollute prototypes with %s', (payload) => {
    configApi.setConfig(JSON.parse(payload));
    for (const config of [configApi.getConfig(), configApi.getConfigCopy()]) {
      expect(Object.getPrototypeOf(config)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(config.flowchart)).toBe(Object.prototype);
      expect((config as Record<string, unknown>).polluted).toBeUndefined();
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('freezes and copies themeVariables when a directive changes the theme', () => {
    configApi.addDirective({ theme: 'dark' });
    const { themeVariables } = configApi.getConfig();
    expect(Object.isFrozen(themeVariables)).toBe(true);
    expect(configApi.getConfigCopy().themeVariables).not.toBe(themeVariables);
  });

  it('keeps non-plain objects such as RegExp as they are', () => {
    const tagNameCheck = /^x-/g;
    configApi.setSiteConfig({ dompurifyConfig: { CUSTOM_ELEMENT_HANDLING: { tagNameCheck } } });
    for (const config of [configApi.getConfig(), configApi.getConfigCopy()]) {
      expect(config.dompurifyConfig?.CUSTOM_ELEMENT_HANDLING?.tagNameCheck).toBe(tagNameCheck);
    }
    expect(Object.isFrozen(tagNameCheck)).toBe(false);
  });
});
