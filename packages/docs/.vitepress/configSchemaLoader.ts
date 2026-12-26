import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { findFragments } from '../../../tools/gen-config/src/fragments.ts';
import {
  collectProperties,
  defName,
  loadFragmentSchema,
  loadSchema,
  resolveRef,
  type Annotation,
  type RootSchema as BaseRootSchema,
  type SchemaNode as BaseSchemaNode,
  type Status as ConfigStatus,
} from '../../../tools/gen-config/src/schema.ts';
import { INTEGRATOR_ONLY_KEYS } from '../../core/src/config/secure.ts';
import { DEFAULT_LIMITS, type LimitName } from '../../core/src/limits/index.ts';
import { DARK_RULES, LIGHT_RULES } from '../../core/src/theme/spec.ts';
import {
  BASE_VARIABLES,
  PALETTE_VARIABLES,
  THEME_VARIABLES,
  TOKEN_VARIABLES,
  type ThemeVarKind,
} from '../../core/src/theme/vocabulary.ts';

export type { ConfigStatus };

const inlineMd = new MarkdownIt({ html: false });
const renderInline = (text: string): string => inlineMd.renderInline(text);

export interface ConfigItem {
  path: string;
  scope: string;
  type: string;
  enumValues?: string[];
  defaultValue?: string;
  sampleValue: string;
  /** An import the JS sample needs, where the sample names a binding. */
  sampleImport?: string;
  active: boolean;
  status: ConfigStatus;
  summary: string;
  summaryHtml: string;
  details?: string;
  detailsHtml?: string;
  description: string;
  replacement?: string;
  replacementHtml?: string;
  integratorOnly: boolean;
  pluginPackage?: string;
  legacyAliases?: string[];
  sharedBase?: boolean;
}

export interface ConfigScopeMeta {
  id: string;
  label: string;
  group: 'core' | 'diagram';
  activeCount: number;
  deprecatedCount: number;
}

export interface ConfigReferenceData {
  scopes: ConfigScopeMeta[];
  items: ConfigItem[];
}

type SchemaNode = BaseSchemaNode;

interface RootSchema extends BaseRootSchema {
  'x-mermaid-fragment'?: {
    id: string;
    aliases?: { from: string; when?: unknown; to: string }[];
    secure?: string[];
  };
}

const getAnnotation = (node?: SchemaNode): Annotation | undefined =>
  node?.['x-mermaid'] as Annotation | undefined;

const getOneOf = (node: SchemaNode): SchemaNode[] | undefined =>
  Array.isArray(node.oneOf) ? (node.oneOf as SchemaNode[]) : undefined;

// Core's own list, so a key core locks is never offered as YAML that core then ignores.
// `fontTables` is a render option, not a schema key, and is integrator-only too.
const INTEGRATOR_ONLY = new Set([...INTEGRATOR_ONLY_KEYS, 'fontTables']);

const SHARED_DIAGRAM_KEYS = new Set([
  'useMaxWidth',
  'markdownAlwaysOn',
  'useWidth',
  'theme',
  'look',
  'layout',
]);

const SCOPE_LABELS: Record<string, string> = {
  global: 'Global',
  plugins: 'Plugins & Layouts',
  themeVariables: 'Theme Variables',
  flowchart: 'Flowchart',
  sequence: 'Sequence',
  class: 'Class',
  state: 'State',
  er: 'ER',
  gantt: 'Gantt',
  architecture: 'Architecture',
  c4: 'C4',
  c4beta: 'C4 (beta)',
  mindmap: 'Mindmap',
  gitGraph: 'GitGraph',
  pie: 'Pie',
  timeline: 'Timeline',
  journey: 'User Journey',
  quadrantChart: 'Quadrant',
  xyChart: 'XY Chart',
  requirement: 'Requirement',
  sankey: 'Sankey',
  packet: 'Packet',
  block: 'Block',
  kanban: 'Kanban',
  radar: 'Radar',
  treemap: 'Treemap',
  venn: 'Venn',
  ishikawa: 'Ishikawa',
  'wardley-beta': 'Wardley',
  cynefin: 'Cynefin',
  treeView: 'TreeView',
  eventmodeling: 'Event Modeling',
  usecase: 'Use Case',
  railroad: 'Railroad',
  agentflow: 'Agentflow',
  json: 'JSON & YAML',
  swimlane: 'Swimlane',
  ascii: 'ASCII Output',
};

const POPULAR_DIAGRAMS = [
  'flowchart',
  'sequence',
  'class',
  'state',
  'er',
  'gantt',
  'architecture',
  'c4',
  'mindmap',
  'gitGraph',
  'pie',
  'timeline',
  'xyChart',
  'quadrantChart',
  'sankey',
  'block',
  'kanban',
  'json',
  'swimlane',
  'agentflow',
];

export const GLOBAL_PRIORITY = [
  'theme',
  'layout',
  'curve',
  'lineHops',
  'groupTitlePosition',
  'markdownAlwaysOn',
  'fontFamily',
  'fontSize',
  'darkMode',
  'securityLevel',
  'linkSchemes',
  'deterministic',
  'output.cssVariables',
  'fontTables',
  'startOnLoad',
  'suppressErrorRendering',
  'limits.maxSourceLength',
  'limits.maxEdges',
  'limits.maxNodes',
  'limits.maxDepth',
  'limits.maxOutputLength',
  'limits.maxLayoutWork',
  'ascii.charset',
  'ascii.maxWidth',
  'ascii.padding',
];

function extractType(
  root: RootSchema,
  node: SchemaNode
): { type: string; enumValues?: string[]; choices?: string[] } {
  const target =
    node.$ref && !defName(node.$ref) ? { ...resolveRef(root, node.$ref), ...node } : node;
  if (target.enum && target.enum.length > 0) {
    const enumValues = target.enum.map((v) => JSON.stringify(v));
    return {
      type: enumValues.length <= 3 ? enumValues.join(' | ') : 'enum',
      enumValues: enumValues.length > 3 ? enumValues : undefined,
      choices: enumValues,
    };
  }
  const oneOf = getOneOf(target);
  if (oneOf && oneOf.length > 0) {
    const parts = oneOf.flatMap((o) =>
      o.enum ? o.enum.map((v) => JSON.stringify(v)) : o.type ? [String(o.type)] : []
    );
    return { type: parts.join(' | ') || 'any' };
  }
  if (target.tsType) {
    const cleaned = target.tsType.replace(/\s+/g, ' ').trim();
    if (cleaned.includes('|') && cleaned.split('|').length > 4) {
      return {
        type: 'enum',
        enumValues: cleaned.split('|').map((s) => s.trim()),
      };
    }
    return { type: cleaned };
  }
  if (defName(target.$ref)) return { type: 'object' };
  if (target.type) return { type: [target.type].flat().join(' | ') };
  return { type: 'any' };
}

export function cleanDescription(raw: string, path: string): { summary: string; details?: string } {
  if (path === 'theme') {
    return {
      summary:
        "Color and geometry theme ('default' unless set, 'auto' to follow prefers-color-scheme).",
    };
  }
  const text = raw
    // Remove internal ADR / DESIGN / rule / issue tags in parens
    .replace(
      /\s*\((?:(?:D\d{2,4}|R-[A-Z]+-\d+|DESIGN\s*§[\d.]+|#[0-9]+|mermaid-js\/mermaid#\d+|v12[^)]*|amending[^)]*)[,;\s]*)+\)/g,
      ''
    )
    .replace(/You may also use `themeCSS` to override this value\.?/gi, '')
    .replace(/\*\*DEPRECATED:[^*]*\*\*\s*/gi, '')
    .trim();

  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return { summary: '' };
  const first = paragraphs[0]!;
  // If the first paragraph itself is very long (> 260 chars), split after first 2 sentences
  if (paragraphs.length === 1 && first.length > 260) {
    const sentences = first.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [first];
    if (sentences.length > 2) {
      return {
        summary: sentences.slice(0, 2).join('').trim(),
        details: sentences.slice(2).join('').trim(),
      };
    }
  }
  return {
    summary: first,
    details: paragraphs.length > 1 ? paragraphs.slice(1).join('\n\n') : undefined,
  };
}

const SAMPLE_COLOUR = '"#4f46e5"';

/** A value of each kind that the theme accepts (`packages/core/src/theme/vocabulary.ts`). */
const THEME_SAMPLES: Readonly<Record<ThemeVarKind, string>> = {
  color: SAMPLE_COLOUR,
  length: '16',
  font: '"Verdana, sans-serif"',
  weight: '600',
  filter: '"none"',
  padding: '16',
  flag: 'true',
  opacity: '0.5',
  palette: '["#4f46e5", "#0ea5e9"]',
};

/**
 * Samples the general rules get wrong: the value has to mean something to the diagram, or the
 * copied snippet only produces a warning.
 */
const SAMPLE_OVERRIDES: Readonly<Record<string, string>> = {
  // A map of node ids to colours.
  'sankey.nodeColors': '{ "a": "#4f46e5" }',
};

/** A sample for a theme variable the schema describes: the schema says `string` for a colour. */
function themeSample(name: string, type: string): string | undefined {
  const kind = THEME_VARIABLES[name]?.kind;
  if (kind !== undefined) return THEME_SAMPLES[kind];
  return type === 'string' ? SAMPLE_COLOUR : undefined;
}

function sampleFor(path: string, type: string, def: unknown, enumValues?: string[]): string {
  if (def !== undefined && def !== null) return JSON.stringify(def);
  const override = SAMPLE_OVERRIDES[path];
  if (override !== undefined) return override;
  if (enumValues && enumValues.length > 0) return enumValues[0]!;
  if (path.startsWith('themeVariables.')) {
    const sample = themeSample(path.slice('themeVariables.'.length), type);
    if (sample !== undefined) return sample;
  }
  if (type.includes('boolean')) return 'true';
  if (type.includes('number') || type.includes('integer')) return '16';
  if (type.includes('array')) return '[]';
  if (type === 'object') return '{}';
  return '"value"';
}

function findPackagesDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../..'), // packages/docs/.vitepress -> packages
    resolve(process.cwd(), '..'), // packages/docs -> packages
    resolve(process.cwd(), 'packages'), // repo root -> packages
  ];
  const found = candidates.find((dir) => existsSync(join(dir, 'core/schema/config.schema.yaml')));
  if (!found) throw new Error('Could not locate packages/core/schema/config.schema.yaml');
  return found;
}

const withRenderedHtml = (items: PlainItem[]): ConfigItem[] =>
  items.map((item) => ({
    ...item,
    summaryHtml: renderInline(item.summary),
    ...(item.details ? { detailsHtml: renderInline(item.details) } : {}),
    ...(item.replacement ? { replacementHtml: renderInline(item.replacement) } : {}),
  }));

/** What each render limit bounds. A limit core adds has to be described here to compile. */
const LIMIT_SUMMARIES: Readonly<Record<LimitName, string>> = {
  maxSourceLength: 'Maximum input diagram length in UTF-16 characters (supersedes maxTextSize).',
  maxEdges: 'Maximum rendered edges per diagram before rejecting with MermaidError { code: "LIMIT" }.',
  maxNodes: 'Maximum vertices/nodes per diagram.',
  maxDepth: 'Maximum container / subgraph nesting depth.',
  maxOutputLength: 'Maximum serialized SVG character length.',
  maxLayoutWork:
    'Maximum steps a layout may take where the other limits do not bound its work, such as the calendar days a Gantt schedule walks.',
};

type PlainItem = Omit<ConfigItem, 'summaryHtml' | 'detailsHtml' | 'replacementHtml'>;

/** One card per limit, with the default core uses (`packages/core/src/limits/index.ts`). */
const limitItems = (): PlainItem[] =>
  (Object.keys(DEFAULT_LIMITS) as LimitName[]).map((name) => ({
    path: `limits.${name}`,
    scope: 'global',
    type: 'number',
    defaultValue: String(DEFAULT_LIMITS[name]),
    sampleValue: String(DEFAULT_LIMITS[name]),
    active: true,
    status: 'honoured',
    summary: LIMIT_SUMMARIES[name],
    description: LIMIT_SUMMARIES[name],
    integratorOnly: true,
  }));

const THEME_TYPES: Readonly<Record<ThemeVarKind, string>> = {
  color: 'string',
  length: 'number | string',
  font: 'string',
  weight: 'number | string',
  filter: 'string',
  padding: 'number | string',
  flag: 'boolean',
  opacity: 'number | string',
  palette: 'string[] | string',
};

/** How a theme variable gets its value when the author does not set it. */
function themeSummary(name: string): string {
  if ((BASE_VARIABLES as readonly string[]).includes(name)) {
    return 'Base variable: every theme sets it, and the other colours are derived from the base variables.';
  }
  if ((TOKEN_VARIABLES as readonly string[]).includes(name)) {
    return 'Shape token: every theme sets it.';
  }
  const light = LIGHT_RULES[name];
  const dark = DARK_RULES[name];
  if (light === undefined && dark === undefined) return 'Set by the theme.';
  if (light === dark || dark === undefined) return `Derived as \`${light}\` unless set.`;
  if (light === undefined) return `Derived as \`${dark}\` in dark themes unless set.`;
  return `Derived as \`${light}\` in light themes and \`${dark}\` in dark themes unless set.`;
}

/**
 * Core's shared theme variables (`packages/core/src/theme/vocabulary.ts`), which the schema
 * leaves open (`themeVariables` is `any`). Each is also the CSS variable `--mermaid-<name>`.
 */
const themeVariableItems = (described: ReadonlySet<string>): PlainItem[] =>
  Object.entries(THEME_VARIABLES)
    .filter(([name]) => !described.has(`themeVariables.${name}`))
    .map(([name, { kind, usedBy }]) => {
      const readers = usedBy.length > 0 ? ` Read by ${usedBy.join(', ')}.` : '';
      const summary = `${themeSummary(name)}${readers}`;
      return {
        path: `themeVariables.${name}`,
        scope: 'themeVariables',
        type: THEME_TYPES[kind],
        sampleValue: THEME_SAMPLES[kind],
        active: true,
        status: 'honoured',
        summary,
        description: summary,
        integratorOnly: false,
      };
    });

const PALETTE_SUMMARY = 'Shared palette: a list of colours that diagrams read by position.';

/** The shared palettes core lists apart from its single-value variables (`PALETTE_VARIABLES`). */
const paletteItems = (described: ReadonlySet<string>): PlainItem[] =>
  PALETTE_VARIABLES.filter(
    (name) => !described.has(`themeVariables.${name}`) && THEME_VARIABLES[name] === undefined
  ).map((name) => ({
    path: `themeVariables.${name}`,
    scope: 'themeVariables',
    type: THEME_TYPES.palette,
    sampleValue: THEME_SAMPLES.palette,
    active: true,
    status: 'honoured',
    summary: PALETTE_SUMMARY,
    description: PALETTE_SUMMARY,
    integratorOnly: false,
  }));

const RUNTIME_INTEGRATOR_ITEMS: ConfigItem[] = withRenderedHtml([
  {
    path: 'deterministic',
    scope: 'global',
    type: 'boolean',
    defaultValue: 'false',
    sampleValue: 'true',
    active: true,
    status: 'honoured',
    summary:
      'Measure text strictly with built-in font metric tables instead of the browser canvas for byte-identical SVG output across machines.',
    description:
      'Measure text strictly with built-in font metric tables instead of the browser canvas for byte-identical SVG output across machines.',
    integratorOnly: true,
  },
  {
    path: 'output.cssVariables',
    scope: 'global',
    type: 'boolean',
    defaultValue: 'true',
    sampleValue: 'false',
    active: true,
    status: 'honoured',
    summary:
      'Emit --mermaid-* CSS custom properties and CSS Color 5 expressions for live re-theming. Set false for static hex/RGB output in sharp, resvg, or Inkscape.',
    description:
      'Emit --mermaid-* CSS custom properties and CSS Color 5 expressions for live re-theming. Set false for static hex/RGB output in sharp, resvg, or Inkscape.',
    integratorOnly: true,
  },
  {
    path: 'linkSchemes',
    scope: 'global',
    type: 'string[]',
    defaultValue: '["http", "https", "mailto"]',
    sampleValue: '["https", "mailto"]',
    active: true,
    status: 'honoured',
    summary: 'Allowed URL schemes for diagram links at securityLevel: "strict" or "loose".',
    description: 'Allowed URL schemes for diagram links at securityLevel: "strict" or "loose".',
    integratorOnly: true,
  },
  {
    path: 'fontTables',
    scope: 'global',
    type: 'FontTable[]',
    sampleValue: '[recursive]',
    sampleImport: "import recursive from 'mermaid/fonts/recursive.json' with { type: 'json' };",
    active: true,
    status: 'honoured',
    summary:
      'Custom font width metric tables (from mermaid/fonts/*.json or npx mermaid font-table) used in Node.js and deterministic renders.',
    description:
      'Custom font width metric tables (from mermaid/fonts/*.json or npx mermaid font-table) used in Node.js and deterministic renders.',
    integratorOnly: true,
  },
  ...limitItems(),
]);

/**
 * Puts the `GLOBAL_PRIORITY` keys first among the global items, in that order. Every other item
 * keeps its place: a comparator that only ranks some pairs is not an ordering, and `sort` then
 * leaves keys wherever its algorithm happens to put them.
 */
function prioritiseGlobal(items: ConfigItem[]): ConfigItem[] {
  const rank = (item: ConfigItem): number => {
    const index = GLOBAL_PRIORITY.indexOf(item.path);
    return index === -1 ? GLOBAL_PRIORITY.length : index;
  };
  // `sort` is stable, so the keys without a priority keep their order.
  const globals = items.filter((item) => item.scope === 'global').sort((a, b) => rank(a) - rank(b));
  let next = 0;
  return items.map((item) => (item.scope === 'global' ? globals[next++]! : item));
}

export function loadConfigReferenceData(): ConfigReferenceData {
  const packagesDir = findPackagesDir();
  const repoRoot = resolve(packagesDir, '..');
  const coreSource = readFileSync(join(packagesDir, 'core/schema/config.schema.yaml'), 'utf8');
  const root = loadSchema(coreSource) as RootSchema;

  const sectionSet = new Set(
    Object.entries(root.properties ?? {})
      .filter(([key, node]) => defName(node.$ref) !== undefined || key === 'elk')
      .map(([key]) => key)
  );

  const rawItems: (ConfigItem & { hasChildren?: boolean })[] = [];

  const collectFromRoot = (
    schemaRoot: RootSchema,
    opts: { pluginPkg?: string; secureRoots?: Set<string>; aliasesByTarget?: Map<string, string[]> }
  ) => {
    const walk = (node: SchemaNode, prefix: string, depth: number) => {
      const props = collectProperties(schemaRoot, node);
      for (const [key, child] of props) {
        const path = prefix === '' ? key : `${prefix}.${key}`;
        const target: SchemaNode =
          child.$ref && !defName(child.$ref)
            ? { ...(resolveRef(schemaRoot, child.$ref) as SchemaNode), ...(child as SchemaNode) }
            : (child as SchemaNode);
        const fallback = defName(child.$ref) ? schemaRoot.$defs?.[defName(child.$ref)!] : undefined;
        const ann: Annotation =
          getAnnotation(child) ??
          getAnnotation(target) ??
          getAnnotation(fallback) ?? { status: 'honoured' };
        const childProps =
          ann.status !== 'removed' && depth < 6 ? collectProperties(schemaRoot, target) : new Map();

        const head = path.split('.')[0]!;
        const tail = path.split('.').slice(1).join('.');

        let scope = 'global';
        if (opts.pluginPkg) {
          scope = 'plugins';
        } else if (head === 'themeVariables') {
          scope = 'themeVariables';
        } else if (sectionSet.has(head) && head !== 'ascii') {
          scope = head;
        } else if (head === 'ascii') {
          scope = 'global';
        }

        const { type, enumValues, choices } = extractType(schemaRoot, child as SchemaNode);
        const rawDesc = target.description ?? fallback?.description ?? '';
        const { summary, details } = cleanDescription(rawDesc, path);
        const active = ann.status === 'honoured';

        const replacementParts: string[] = [];
        if (ann.movedTo) replacementParts.push(`Moved to ${ann.movedTo}`);
        if (ann.replacement) replacementParts.push(ann.replacement);

        rawItems.push({
          path,
          scope,
          type,
          ...(enumValues ? { enumValues } : {}),
          ...(target.default !== undefined ? { defaultValue: JSON.stringify(target.default) } : {}),
          sampleValue: sampleFor(path, type, target.default, choices ?? enumValues),
          active,
          status: ann.status,
          summary,
          summaryHtml: renderInline(summary),
          ...(details ? { details, detailsHtml: renderInline(details) } : {}),
          description: details ? `${summary}\n\n${details}` : summary,
          ...(replacementParts.length > 0
            ? {
                replacement: replacementParts.join(' — '),
                replacementHtml: renderInline(replacementParts.join(' — ')),
              }
            : {}),
          integratorOnly:
            INTEGRATOR_ONLY.has(head) || Boolean(opts.secureRoots && opts.secureRoots.has(head)),
          ...(opts.pluginPkg ? { pluginPackage: opts.pluginPkg } : {}),
          ...(opts.aliasesByTarget?.get(path)
            ? { legacyAliases: opts.aliasesByTarget.get(path) }
            : {}),
          ...(scope !== 'global' &&
          scope !== 'plugins' &&
          scope !== 'themeVariables' &&
          SHARED_DIAGRAM_KEYS.has(tail)
            ? { sharedBase: true }
            : {}),
          hasChildren: childProps.size > 0,
        });

        if (childProps.size > 0) {
          walk(target, path, depth + 1);
        }
      }
    };
    walk(schemaRoot, '', 0);
  };

  collectFromRoot(root, {});

  // Load public plugin config fragments via tools/gen-config
  for (const { pkg, source: fragmentSource } of findFragments(repoRoot)) {
    const pkgJsonPath = join(repoRoot, pkg, 'package.json');
    if (!existsSync(pkgJsonPath)) continue;
    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
      name: string;
      private?: boolean;
    };
    if (pkgJson.private === true) continue;

    const fragRoot = loadFragmentSchema(fragmentSource) as RootSchema;
    const meta = fragRoot['x-mermaid-fragment'];
    const aliasesByTarget = new Map<string, string[]>();
    for (const a of meta?.aliases ?? []) {
      // Keep top-level concise aliases (skip listing 33 per-diagram look aliases)
      if (a.from.includes('.') && a.to === 'handDrawn') continue;
      const label = a.when !== undefined ? `${a.from}: ${JSON.stringify(a.when)}` : a.from;
      const list = aliasesByTarget.get(a.to) ?? [];
      list.push(label);
      aliasesByTarget.set(a.to, list);
    }
    collectFromRoot(fragRoot, {
      pluginPkg: pkgJson.name,
      secureRoots: new Set(meta?.secure ?? []),
      aliasesByTarget,
    });
  }

  // Filter out pure object container headers that have leaf children, plus unported 'pending' placeholders
  const described = rawItems
    .filter((item) => !item.hasChildren && item.status !== 'pending')
    .map(({ hasChildren: _hc, ...rest }) => rest);
  const describedPaths = new Set(described.map((item) => item.path));
  const items = prioritiseGlobal([
    ...withRenderedHtml(themeVariableItems(describedPaths)),
    ...withRenderedHtml(paletteItems(describedPaths)),
    ...described,
    ...RUNTIME_INTEGRATOR_ITEMS,
  ]);

  // Build scope metadata with counts
  const counts = new Map<string, { active: number; deprecated: number }>();
  for (const item of items) {
    const entry = counts.get(item.scope) ?? { active: 0, deprecated: 0 };
    if (item.active) entry.active++;
    else entry.deprecated++;
    counts.set(item.scope, entry);
  }

  const coreOrder = ['global', 'plugins', 'themeVariables'];
  const coreScopes: ConfigScopeMeta[] = coreOrder
    .filter((id) => counts.has(id))
    .map((id) => ({
      id,
      label: SCOPE_LABELS[id] ?? id,
      group: 'core',
      activeCount: counts.get(id)!.active,
      deprecatedCount: counts.get(id)!.deprecated,
    }));

  const diagramIds = [...counts.keys()]
    .filter((id) => !coreOrder.includes(id))
    .sort((a, b) => {
      const ia = POPULAR_DIAGRAMS.indexOf(a);
      const ib = POPULAR_DIAGRAMS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (SCOPE_LABELS[a] ?? a).localeCompare(SCOPE_LABELS[b] ?? b);
    });

  const diagramScopes: ConfigScopeMeta[] = diagramIds.map((id) => ({
    id,
    label: SCOPE_LABELS[id] ?? id,
    group: 'diagram',
    activeCount: counts.get(id)!.active,
    deprecatedCount: counts.get(id)!.deprecated,
  }));

  return {
    scopes: [...coreScopes, ...diagramScopes],
    items,
  };
}
