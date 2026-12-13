import assignWithDepth from './assignWithDepth.js';
import { log } from './logger.js';
import theme from './themes/index.js';
import config from './defaultConfig.js';
import type { BaseDiagramConfig, MermaidConfig } from './config.type.js';
import { getDiagramConfigKey } from './diagram-api/diagramConfigKeys.js';
import { sanitizeDirective } from './utils/sanitizeDirective.js';

export const defaultConfig: MermaidConfig = Object.freeze(config);

/** Settings a diagram type may default, and a user may set, for one diagram type alone. */
const APPEARANCE_KEYS = ['theme', 'look', 'layout'] as const;

type AppearanceKey = (typeof APPEARANCE_KEYS)[number];

type DiagramAppearance = Pick<BaseDiagramConfig, AppearanceKey>;

/** Kept in step with the schema's `look` enum by `config.appearance.spec.ts`. */
const LOOKS = new Set(['classic', 'handDrawn', 'neo']);

/**
 * Whether an appearance value is one this build answers to. `initialize()` normalises an
 * unknown top-level `theme`, so the diagram-scoped keys need the same guard or they would
 * carry a name no stylesheet matches. `layout` is exempt: its registry is extensible, and
 * `getRegisteredLayoutAlgorithm` falls back at render time.
 */
const isUsableAppearance = (key: AppearanceKey, value: string) => {
  if (key === 'theme') {
    // `'null'` is the documented sentinel for disabling the pre-defined themes.
    // `hasOwn`, not `in`: the registry is an object literal, so `__proto__` and
    // `constructor` satisfy `in` and then have no `getThemeVariables`.
    return value === 'null' || Object.hasOwn(theme, value);
  }
  return key !== 'look' || LOOKS.has(value);
};

/**
 * Reads one appearance setting from one config layer, diagram-scoped value first. A value
 * this build cannot render is passed over rather than winning, so a bogus `flowchart.theme`
 * falls back to the `theme` set beside it before the next layer is tried.
 */
const readAppearance = (
  layer: MermaidConfig | undefined,
  diagramConfigKey: string,
  key: AppearanceKey
): DiagramAppearance[AppearanceKey] => {
  if (!layer) {
    return undefined;
  }
  const section = (layer as Record<string, DiagramAppearance | undefined>)[diagramConfigKey];
  return [section?.[key], layer[key]].find(
    (value) => value !== undefined && isUsableAppearance(key, value)
  );
};

/**
 * Converts a string/boolean into a boolean
 *
 * @param val - String or boolean to convert
 * @returns The result from the input
 */
export const evaluate = (val?: string | boolean | null): boolean =>
  val === false || ['false', 'null', '0'].includes(String(val).trim().toLowerCase()) ? false : true;

let siteConfig: MermaidConfig = assignWithDepth({}, defaultConfig);
let configFromInitialize: MermaidConfig;
/** What the user handed to {@link setSiteConfig}, unmerged with the defaults so the
 * appearance resolution can tell a user's value from the schema's. */
let siteConfigDelta: MermaidConfig = {};
let directives: MermaidConfig[] = [];
let currentConfig: MermaidConfig = assignWithDepth({}, defaultConfig);
/** Frozen copy of `currentConfig` handed out by {@link getConfig}; dropped whenever it changes. */
let configSnapshot: MermaidConfig | undefined;
/** Config section of the diagram in scope; `undefined` leaves the global defaults in charge. */
let diagramConfigKey: string | undefined;

/**
 * Resolves `theme`, `look` and `layout` onto the top level of `cfg`, where renderers read
 * them. Highest first: frontmatter/directive, `initialize()`, diagram default, global default.
 */
const resolveAppearance = (cfg: MermaidConfig, sumOfDirectives: MermaidConfig) => {
  if (!diagramConfigKey) {
    return;
  }
  const layers: MermaidConfig[] = [
    sumOfDirectives,
    // `setConfig` passes only its own object as the directive list, so consult the real
    // directives too, or a diagram default wins back over frontmatter. Later ones win.
    ...[...directives].reverse(),
    siteConfigDelta,
    defaultConfig,
  ];
  const section = (cfg as Record<string, DiagramAppearance | undefined>)[diagramConfigKey];
  for (const key of APPEARANCE_KEYS) {
    for (const layer of layers) {
      const value = readAppearance(layer, diagramConfigKey, key);
      if (value === undefined) {
        continue;
      }
      // Optional strings on both sides, but TS cannot see that through the key union.
      (cfg as Record<AppearanceKey, string>)[key] = value;
      // Keep the section in step, so `getConfig().flowchart.look` cannot contradict `.look`.
      if (section?.[key] !== undefined) {
        (section as Record<AppearanceKey, string>)[key] = value;
      }
      break;
    }
  }
};

const updateCurrentConfig = (siteCfg: MermaidConfig, _directives: MermaidConfig[]) => {
  // start with config being the siteConfig
  let cfg: MermaidConfig = assignWithDepth({}, siteCfg);
  // let sCfg = assignWithDepth(defaultConfig, siteConfigDelta);

  // Join directives
  let sumOfDirectives: MermaidConfig = {};
  for (const d of _directives) {
    sanitize(d);
    // Apply the data from the directive where the overrides the themeVariables
    sumOfDirectives = assignWithDepth(sumOfDirectives, d);
  }

  cfg = assignWithDepth(cfg, sumOfDirectives);

  resolveAppearance(cfg, sumOfDirectives);

  // `cfg.themeVariables` were built from `siteCfg.theme`, and stylesheets gate their rules
  // on the theme *name*, so a resolved theme of another name needs them rebuilt.
  const themeWasOverridden = Boolean(sumOfDirectives.theme) || cfg.theme !== siteCfg.theme;
  if (themeWasOverridden && cfg.theme && Object.hasOwn(theme, cfg.theme)) {
    // Only `configFromInitialize` holds the variables as the user wrote them; the site
    // config's are already derived, and feeding those back would override the new theme.
    const tmpConfigFromInitialize = assignWithDepth({}, configFromInitialize);
    const themeVariables = assignWithDepth(
      tmpConfigFromInitialize.themeVariables || {},
      sumOfDirectives.themeVariables
    );
    cfg.themeVariables = {
      ...theme[cfg.theme as keyof typeof theme].getThemeVariables(themeVariables),
    };
  }

  currentConfig = cfg;
  configSnapshot = undefined;
  checkConfig(currentConfig);
  return currentConfig;
};

/**
 * Names the diagram type being parsed or rendered, so its own appearance defaults apply.
 *
 * @param diagramType - The type `detectType` returned, e.g. `flowchart-v2`; `undefined` to leave scope.
 */
export const setDiagramConfigScope = (diagramType?: string) => {
  diagramConfigKey = diagramType === undefined ? undefined : getDiagramConfigKey(diagramType);
  updateCurrentConfig(siteConfig, directives);
};

/**
 * Sets the `siteConfig` to the desired values.
 *
 * The `siteConfig` is a protected configuration for repeat use. Calls
 * to {@link reset} will reset the `currentConfig` to `siteConfig`.
 *
 * @param conf - The config to use as `siteConfig`. This will be merged with the `defaultConfig`.
 * @returns The new siteConfig
 */
export const setSiteConfig = (conf: MermaidConfig): MermaidConfig => {
  siteConfig = assignWithDepth({}, defaultConfig);
  siteConfig = assignWithDepth(siteConfig, conf);
  siteConfigDelta = assignWithDepth({}, conf);

  // `hasOwn` rather than a truthiness check on `theme[conf.theme]`: `Object.prototype`
  // members are truthy and carry no `getThemeVariables`.
  if (conf.theme && Object.hasOwn(theme, conf.theme)) {
    siteConfig.themeVariables = theme[conf.theme as keyof typeof theme].getThemeVariables(
      conf.themeVariables
    );
  }

  updateCurrentConfig(siteConfig, directives);
  return siteConfig;
};

export const saveConfigFromInitialize = (conf: MermaidConfig): void => {
  configFromInitialize = assignWithDepth({}, conf);
};

export const updateSiteConfig = (conf: MermaidConfig): MermaidConfig => {
  siteConfig = assignWithDepth(siteConfig, conf);
  siteConfigDelta = assignWithDepth(siteConfigDelta, conf);
  updateCurrentConfig(siteConfig, directives);

  return siteConfig;
};

/**
 * Returns a copy of the current `siteConfig` base configuration.
 *
 * @returns The siteConfig
 */
export const getSiteConfig = (): MermaidConfig => {
  return assignWithDepth({}, siteConfig);
};

/**
 * Updates the `currentConfig` with the provided `conf` after sanitization.
 *
 * @deprecated Any changes to the `currentConfig` would be overwritten by the
 *             next call to {@link addDirective} or {@link reset}.
 * @param conf - The potential currentConfig
 * @returns The currentConfig merged with the sanitized conf
 */
export const setConfig = (conf: MermaidConfig): MermaidConfig => {
  // Sanitizing edits the directive in place, and `conf` may be a frozen `getConfig()` result.
  updateCurrentConfig(currentConfig, [copyConfig(conf, false)]);

  return getConfig();
};

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const copyConfig = <T>(value: T, freeze: boolean): T => {
  if (Array.isArray(value)) {
    const copy = value.map((item: unknown) => copyConfig(item, freeze));
    return (freeze ? Object.freeze(copy) : copy) as T;
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__') {
      continue;
    }
    copy[key] = copyConfig(value[key], freeze);
  }
  return (freeze ? Object.freeze(copy) : copy) as T;
};

// TODO(v13, frozen config): code outside mermaid (third-party diagrams, detectors, `init()`
// hooks, layout plugins) still gets a mutable copy, so freezing stays invisible to it in v12.
// Each of those copies carries this tag: in v13, hand out the snapshot there too, document
// that config objects are read-only, and delete the copies (search the tag to find them all).
/**
 * Returns the `currentConfig` as a deeply frozen object, shared by every caller until the
 * config next changes. Copy before modifying it.
 *
 * @returns The currentConfig
 */
export const getConfig = (): MermaidConfig => {
  return (configSnapshot ??= copyConfig(currentConfig, true));
};

/**
 * Returns a mutable deep copy of `config` (the `currentConfig` by default), for callers outside
 * the render path or that need to modify a `getConfig()` result.
 *
 * @param config - The config to copy
 * @returns A mutable deep copy of the config
 */
export const getConfigCopy = (config: MermaidConfig = currentConfig): MermaidConfig =>
  copyConfig(config, false);

/**
 * Ensures options parameter does not attempt to override `siteConfig` secure keys.
 *
 * @remarks Modifies options in-place.
 *
 * @param options - The potential `setConfig` parameter
 */
export const sanitize = (options: any) => {
  if (!options) {
    return;
  }
  // Checking that options are not in the list of excluded options
  ['secure', ...(siteConfig.secure ?? [])].forEach((key) => {
    if (Object.hasOwn(options, key)) {
      // DO NOT attempt to print options[key] within `${}` as a malicious script
      // can exploit the logger's attempt to stringify the value and execute arbitrary code
      log.debug(`Denied attempt to modify a secure key ${key}`, options[key]);
      delete options[key];
    }
  });

  // Check that there no attempts of prototype pollution
  Object.keys(options).forEach((key) => {
    if (key.startsWith('__')) {
      delete options[key];
    }
  });
  // Check that there no attempts of xss, there should be no tags at all in the directive
  // blocking data urls as base64 urls can contain svg's with inline script tags
  Object.keys(options).forEach((key) => {
    if (typeof options[key] === 'string') {
      const isCssKey = key === 'themeCSS' || key.endsWith('themeCSS');
      const hasInvalidChars = isCssKey
        ? options[key].includes('<') || options[key].includes('url(data:')
        : options[key].includes('<') ||
          options[key].includes('>') ||
          options[key].includes('url(data:');

      if (hasInvalidChars) {
        delete options[key];
      }
    }
    if (typeof options[key] === 'object') {
      sanitize(options[key]);
    }
  });
};

/**
 * Pushes in a directive to the configuration
 *
 * @param directive - The directive to push in
 */
export const addDirective = (directive: MermaidConfig) => {
  sanitizeDirective(directive);

  // If the directive has a fontFamily, but no themeVariables, add the fontFamily to the themeVariables
  if (directive.fontFamily && !directive.themeVariables?.fontFamily) {
    directive.themeVariables = {
      ...directive.themeVariables,
      fontFamily: directive.fontFamily,
    };
  }

  directives.push(directive);
  updateCurrentConfig(siteConfig, directives);
};

/**
 * Resets the current config and applied directives to the provided config.
 *
 * @param config - the value to reset the `currentConfig` to.
 * Defaults to the current `siteConfig` (e.g the value returned by {@link getSiteConfig}).
 */
export const reset = (config = siteConfig): void => {
  // Replace current config with siteConfig
  directives = [];
  // Leave diagram scope too, or a stale type keeps applying its appearance defaults.
  diagramConfigKey = undefined;
  updateCurrentConfig(config, directives);
};

const ConfigWarning = {
  LAZY_LOAD_DEPRECATED:
    'The configuration options lazyLoadedDiagrams and loadExternalDiagramsAtStartup are deprecated. Please use registerExternalDiagrams instead.',
  FLOWCHART_HTML_LABELS_DEPRECATED:
    'flowchart.htmlLabels is deprecated. Please use global htmlLabels instead.',
} as const;

type ConfigWarningStrings = keyof typeof ConfigWarning;
const issuedWarnings: Partial<Record<ConfigWarningStrings, boolean>> = {};
const issueWarning = (warning: ConfigWarningStrings) => {
  if (issuedWarnings[warning]) {
    return;
  }
  log.warn(ConfigWarning[warning]);
  issuedWarnings[warning] = true;
};

const checkConfig = (config: MermaidConfig) => {
  if (!config) {
    return;
  }
  // @ts-expect-error Properties were removed in v10. Warning should exist.
  if (config.lazyLoadedDiagrams || config.loadExternalDiagramsAtStartup) {
    issueWarning('LAZY_LOAD_DEPRECATED');
  }
};

export const getUserDefinedConfig = (): MermaidConfig => {
  let userConfig: MermaidConfig = {};

  if (configFromInitialize) {
    userConfig = assignWithDepth(userConfig, configFromInitialize);
  }

  for (const d of directives) {
    userConfig = assignWithDepth(userConfig, d);
  }

  return userConfig;
};

/**
 * Helper function to handle deprecated flowchart.htmlLabels
 * @param config - The configuration object (merged config with defaults)
 * @returns The effective htmlLabels value based on precedence: root flowchart  default
 */
export const getEffectiveHtmlLabels = (config: MermaidConfig): boolean => {
  // != instead of !== handles null case
  if (config.flowchart?.htmlLabels != undefined) {
    issueWarning('FLOWCHART_HTML_LABELS_DEPRECATED');
  }
  return evaluate(config.htmlLabels ?? config.flowchart?.htmlLabels ?? true);
};
