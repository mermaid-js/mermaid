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

const INTEGRATOR_ONLY = new Set([
  'secure',
  'securityLevel',
  'startOnLoad',
  'maxTextSize',
  'maxEdges',
  'suppressErrorRendering',
  'limits',
  'measurer',
  'deterministic',
  'idPrefix',
  'output',
  'linkSchemes',
  'cdnBase',
  'fontTables',
]);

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

const GLOBAL_PRIORITY = [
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

function sampleFor(type: string, def: unknown, enumValues?: string[]): string {
  if (def !== undefined && def !== null) return JSON.stringify(def);
  if (enumValues && enumValues.length > 0) return enumValues[0]!;
  if (type.includes('boolean')) return 'true';
  if (type.includes('number') || type.includes('integer')) return '16';
  if (type.includes('array')) return '[]';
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

const withRenderedHtml = (
  items: Omit<ConfigItem, 'summaryHtml' | 'detailsHtml' | 'replacementHtml'>[]
): ConfigItem[] =>
  items.map((item) => ({
    ...item,
    summaryHtml: renderInline(item.summary),
    ...(item.details ? { detailsHtml: renderInline(item.details) } : {}),
    ...(item.replacement ? { replacementHtml: renderInline(item.replacement) } : {}),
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
    active: true,
    status: 'honoured',
    summary:
      'Custom font width metric tables (from mermaid/fonts/*.json or npx mermaid font-table) used in Node.js and deterministic renders.',
    description:
      'Custom font width metric tables (from mermaid/fonts/*.json or npx mermaid font-table) used in Node.js and deterministic renders.',
    integratorOnly: true,
  },
  {
    path: 'limits.maxSourceLength',
    scope: 'global',
    type: 'number',
    defaultValue: '50000',
    sampleValue: '50000',
    active: true,
    status: 'honoured',
    summary: 'Maximum input diagram length in UTF-16 characters (supersedes maxTextSize).',
    description: 'Maximum input diagram length in UTF-16 characters (supersedes maxTextSize).',
    integratorOnly: true,
  },
  {
    path: 'limits.maxEdges',
    scope: 'global',
    type: 'number',
    defaultValue: '5000',
    sampleValue: '5000',
    active: true,
    status: 'honoured',
    summary: 'Maximum rendered edges per diagram before rejecting with MermaidError { code: "LIMIT" }.',
    description:
      'Maximum rendered edges per diagram before rejecting with MermaidError { code: "LIMIT" }.',
    integratorOnly: true,
  },
  {
    path: 'limits.maxNodes',
    scope: 'global',
    type: 'number',
    defaultValue: '10000',
    sampleValue: '10000',
    active: true,
    status: 'honoured',
    summary: 'Maximum vertices/nodes per diagram.',
    description: 'Maximum vertices/nodes per diagram.',
    integratorOnly: true,
  },
  {
    path: 'limits.maxDepth',
    scope: 'global',
    type: 'number',
    defaultValue: '100',
    sampleValue: '100',
    active: true,
    status: 'honoured',
    summary: 'Maximum container / subgraph nesting depth.',
    description: 'Maximum container / subgraph nesting depth.',
    integratorOnly: true,
  },
  {
    path: 'limits.maxOutputLength',
    scope: 'global',
    type: 'number',
    defaultValue: '4000000',
    sampleValue: '4000000',
    active: true,
    status: 'honoured',
    summary: 'Maximum serialized SVG character length.',
    description: 'Maximum serialized SVG character length.',
    integratorOnly: true,
  },
]);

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
          sampleValue: sampleFor(type, target.default, choices ?? enumValues),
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
  const items: ConfigItem[] = [
    ...rawItems
      .filter((item) => !item.hasChildren && item.status !== 'pending')
      .map(({ hasChildren: _hc, ...rest }) => rest),
    ...RUNTIME_INTEGRATOR_ITEMS,
  ].sort((a, b) => {
    if (a.scope === 'global' && b.scope === 'global') {
      const ia = GLOBAL_PRIORITY.indexOf(a.path);
      const ib = GLOBAL_PRIORITY.indexOf(b.path);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
    }
    return 0;
  });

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
