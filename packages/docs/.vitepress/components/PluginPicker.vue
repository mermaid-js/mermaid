<script lang="ts">
import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bashLang from 'shiki/langs/bash.mjs';
import tsLang from 'shiki/langs/typescript.mjs';
import githubDark from 'shiki/themes/github-dark.mjs';
import githubLight from 'shiki/themes/github-light.mjs';

const highlighter = createHighlighterCoreSync({
  themes: [githubLight, githubDark],
  langs: [tsLang, bashLang],
  engine: createJavaScriptRegexEngine(),
});
</script>

<script setup lang="ts">
import { computed, ref } from 'vue';

type PackageManager = 'npm' | 'pnpm' | 'yarn';
type BundleMode = 'full' | 'max' | 'base';
type TargetEnv = 'browser' | 'node';

interface PluginOption {
  id: string;
  pkg: string;
  label: string;
  kind: 'extension' | 'layout';
  importStmt: string;
  symbol: string;
  description: string;
  depLabel: string;
  sizeHint: string;
}

interface DiagramOption {
  id: string;
  pkg: string;
  exportName: string;
  label: string;
  supportsAscii: boolean;
}

const props = withDefaults(
  defineProps<{
    initialMode?: BundleMode;
  }>(),
  {
    initialMode: 'full',
  }
);

const PLUGINS: PluginOption[] = [
  {
    id: 'icons',
    pkg: '@mermaid-js/plugin-icons',
    label: 'Icons',
    kind: 'extension',
    importStmt: "import { icons } from '@mermaid-js/plugin-icons';",
    symbol: 'icons',
    description: 'Iconify icon packs (fa:, logos:, mindmap & architecture icons)',
    depLabel: '0 deps',
    sizeHint: '+5.1 kB gz',
  },
  {
    id: 'math',
    pkg: '@mermaid-js/plugin-math',
    label: 'TeX Math',
    kind: 'extension',
    importStmt: "import { math } from '@mermaid-js/plugin-math';",
    symbol: 'math',
    description: '$$…$$ math typeset to SVG paths (lazy 662 kB MathJax chunk on use)',
    depLabel: 'lazy MathJax',
    sizeHint: '+0.6 kB gz (lazy)',
  },
  {
    id: 'hand-drawn',
    pkg: '@mermaid-js/plugin-hand-drawn',
    label: 'Hand-Drawn Look',
    kind: 'extension',
    importStmt: "import { handDrawn } from '@mermaid-js/plugin-hand-drawn';",
    symbol: 'handDrawn',
    description: 'Deterministic sketch style (handDrawn: true)',
    depLabel: 'roughjs',
    sizeHint: '+10.9 kB gz',
  },
  {
    id: 'interactions',
    pkg: '@mermaid-js/plugin-interactions',
    label: 'Interactions',
    kind: 'extension',
    importStmt: "import { interactions } from '@mermaid-js/plugin-interactions';",
    symbol: 'interactions',
    description: 'Click callbacks, sequence menus, JSON fold & pie hover',
    depLabel: '0 deps',
    sizeHint: '+4.9 kB gz',
  },
  {
    id: 'html-labels',
    pkg: '@mermaid-js/plugin-html-labels',
    label: 'HTML Labels',
    kind: 'extension',
    importStmt: "import { htmlLabels } from '@mermaid-js/plugin-html-labels';",
    symbol: 'htmlLabels',
    description: 'Sanitized <foreignObject> HTML in labels (htmlLabels: true)',
    depLabel: 'dompurify',
    sizeHint: '+16.5 kB gz',
  },
  {
    id: 'layout-elk',
    pkg: '@mermaid-js/layout-elk',
    label: 'ELK Layouts',
    kind: 'layout',
    importStmt: "import elkLayouts from '@mermaid-js/layout-elk';",
    symbol: 'elkLayouts',
    description: 'elk, elk.layered, elk.stress, elk.mrtree, elk.force, elk.radial (lazy 441 kB chunk)',
    depLabel: 'elkjs (lazy)',
    sizeHint: '+0.8 kB gz (lazy)',
  },
  {
    id: 'layout-tidy-tree',
    pkg: '@mermaid-js/layout-tidy-tree',
    label: 'Tidy Tree Layout',
    kind: 'layout',
    importStmt: "import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';",
    symbol: 'tidyTreeLayouts',
    description: "Non-layered hierarchical tree layout (layout: 'tidy-tree')",
    depLabel: '0 deps',
    sizeHint: '+2.4 kB gz',
  },
];

const DIAGRAMS: DiagramOption[] = [
  {
    id: 'flowchart',
    pkg: '@mermaid-js/diagram-flowchart',
    exportName: 'flowchart',
    label: 'Flowchart & Swimlane',
    supportsAscii: true,
  },
  {
    id: 'sequence',
    pkg: '@mermaid-js/diagram-sequence',
    exportName: 'sequence',
    label: 'Sequence',
    supportsAscii: true,
  },
  {
    id: 'class',
    pkg: '@mermaid-js/diagram-class',
    exportName: 'classDiagram',
    label: 'Class',
    supportsAscii: false,
  },
  {
    id: 'state',
    pkg: '@mermaid-js/diagram-state',
    exportName: 'state',
    label: 'State',
    supportsAscii: false,
  },
  {
    id: 'er',
    pkg: '@mermaid-js/diagram-er',
    exportName: 'er',
    label: 'ER',
    supportsAscii: true,
  },
  // Remaining diagrams (A–Z)
  {
    id: 'agentflow',
    pkg: '@mermaid-js/diagram-agentflow',
    exportName: 'agentflow',
    label: 'Agentflow',
    supportsAscii: true,
  },
  {
    id: 'architecture',
    pkg: '@mermaid-js/diagram-architecture',
    exportName: 'architecture',
    label: 'Architecture',
    supportsAscii: false,
  },
  {
    id: 'block',
    pkg: '@mermaid-js/diagram-block',
    exportName: 'block',
    label: 'Block',
    supportsAscii: true,
  },
  {
    id: 'c4',
    pkg: '@mermaid-js/diagram-c4',
    exportName: 'c4',
    label: 'C4',
    supportsAscii: true,
  },
  {
    id: 'cynefin',
    pkg: '@mermaid-js/diagram-cynefin',
    exportName: 'cynefin',
    label: 'Cynefin',
    supportsAscii: false,
  },
  {
    id: 'eventmodeling',
    pkg: '@mermaid-js/diagram-eventmodeling',
    exportName: 'eventmodeling',
    label: 'Event Modeling',
    supportsAscii: false,
  },
  {
    id: 'gantt',
    pkg: '@mermaid-js/diagram-gantt',
    exportName: 'gantt',
    label: 'Gantt',
    supportsAscii: false,
  },
  {
    id: 'gitGraph',
    pkg: '@mermaid-js/diagram-gitgraph',
    exportName: 'gitGraph',
    label: 'GitGraph',
    supportsAscii: false,
  },
  {
    id: 'info',
    pkg: '@mermaid-js/diagram-info',
    exportName: 'info',
    label: 'Info',
    supportsAscii: true,
  },
  {
    id: 'ishikawa',
    pkg: '@mermaid-js/diagram-ishikawa',
    exportName: 'ishikawa',
    label: 'Ishikawa',
    supportsAscii: true,
  },
  {
    id: 'json',
    pkg: '@mermaid-js/diagram-json',
    exportName: 'json',
    label: 'JSON & YAML',
    supportsAscii: true,
  },
  {
    id: 'kanban',
    pkg: '@mermaid-js/diagram-kanban',
    exportName: 'kanban',
    label: 'Kanban',
    supportsAscii: true,
  },
  {
    id: 'mindmap',
    pkg: '@mermaid-js/diagram-mindmap',
    exportName: 'mindmap',
    label: 'Mindmap',
    supportsAscii: false,
  },
  {
    id: 'packet',
    pkg: '@mermaid-js/diagram-packet',
    exportName: 'packet',
    label: 'Packet',
    supportsAscii: true,
  },
  {
    id: 'pie',
    pkg: '@mermaid-js/diagram-pie',
    exportName: 'pie',
    label: 'Pie',
    supportsAscii: false,
  },
  {
    id: 'quadrantChart',
    pkg: '@mermaid-js/diagram-quadrant',
    exportName: 'quadrant',
    label: 'Quadrant',
    supportsAscii: false,
  },
  {
    id: 'radar',
    pkg: '@mermaid-js/diagram-radar',
    exportName: 'radar',
    label: 'Radar',
    supportsAscii: false,
  },
  {
    id: 'railroad',
    pkg: '@mermaid-js/diagram-railroad',
    exportName: 'railroad',
    label: 'Railroad',
    supportsAscii: true,
  },
  {
    id: 'requirement',
    pkg: '@mermaid-js/diagram-requirement',
    exportName: 'requirement',
    label: 'Requirement',
    supportsAscii: true,
  },
  {
    id: 'sankey',
    pkg: '@mermaid-js/diagram-sankey',
    exportName: 'sankey',
    label: 'Sankey',
    supportsAscii: false,
  },
  {
    id: 'timeline',
    pkg: '@mermaid-js/diagram-timeline',
    exportName: 'timeline',
    label: 'Timeline',
    supportsAscii: false,
  },
  {
    id: 'treemap',
    pkg: '@mermaid-js/diagram-treemap',
    exportName: 'treemap',
    label: 'Treemap',
    supportsAscii: false,
  },
  {
    id: 'treeView',
    pkg: '@mermaid-js/diagram-treeview',
    exportName: 'treeView',
    label: 'TreeView',
    supportsAscii: true,
  },
  {
    id: 'usecase',
    pkg: '@mermaid-js/diagram-usecase',
    exportName: 'usecase',
    label: 'Use Case',
    supportsAscii: true,
  },
  {
    id: 'journey',
    pkg: '@mermaid-js/diagram-journey',
    exportName: 'journey',
    label: 'User Journey',
    supportsAscii: false,
  },
  {
    id: 'venn',
    pkg: '@mermaid-js/diagram-venn',
    exportName: 'venn',
    label: 'Venn',
    supportsAscii: false,
  },
  {
    id: 'wardley',
    pkg: '@mermaid-js/diagram-wardley',
    exportName: 'wardley',
    label: 'Wardley',
    supportsAscii: false,
  },
  {
    id: 'xychart',
    pkg: '@mermaid-js/diagram-xychart',
    exportName: 'xychart',
    label: 'XY Chart',
    supportsAscii: false,
  },
  {
    id: 'zenuml',
    pkg: '@mermaid-js/diagram-zenuml',
    exportName: 'zenuml',
    label: 'ZenUML',
    supportsAscii: false,
  },
];

const pm = ref<PackageManager>('npm');
const mode = ref<BundleMode>(props.initialMode);
const target = ref<TargetEnv>('browser');
const includeAscii = ref(false);
const useNodeAutoload = ref(false);
const activePreset = ref<'default' | 'v12-parity' | 'docs-math' | 'slim-flow' | null>('default');

const selectedPlugins = ref<Set<string>>(new Set());
const selectedDiagrams = ref<Set<string>>(new Set(['flowchart', 'sequence']));

const copiedInstall = ref(false);
const copiedCode = ref(false);

const EXTENSION_PLUGINS = PLUGINS.filter((p) => p.kind === 'extension');
const LAYOUT_PLUGINS = PLUGINS.filter((p) => p.kind === 'layout');
const BROWSER_ONLY_PLUGIN_IDS = new Set(['html-labels', 'interactions']);
const MAX_INCLUDED_FEATURES = [
  'All 34 diagrams',
  'TeX Math',
  'Icons',
  'Hand-Drawn',
  'Interactions',
  'HTML Labels',
  'ELK Layout',
  'Tidy-Tree Layout',
];

const visibleExtensionPlugins = computed(() =>
  target.value === 'node'
    ? EXTENSION_PLUGINS.filter((p) => !BROWSER_ONLY_PLUGIN_IDS.has(p.id))
    : EXTENSION_PLUGINS
);

function toggleDiagram(id: string) {
  activePreset.value = null;
  const next = new Set(selectedDiagrams.value);
  if (next.has(id)) {
    if (next.size <= 1) return;
    next.delete(id);
  } else {
    next.add(id);
  }
  selectedDiagrams.value = next;
}

function togglePlugin(id: string) {
  activePreset.value = null;
  const next = new Set(selectedPlugins.value);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  selectedPlugins.value = next;
}

function applyPreset(preset: 'default' | 'v12-parity' | 'docs-math' | 'slim-flow') {
  activePreset.value = preset;
  if (preset === 'default') {
    target.value = 'browser';
    mode.value = 'full';
    selectedPlugins.value = new Set();
    includeAscii.value = false;
    useNodeAutoload.value = false;
  } else if (preset === 'v12-parity') {
    target.value = 'browser';
    mode.value = 'max';
    selectedPlugins.value = new Set(['icons']);
    includeAscii.value = false;
    useNodeAutoload.value = false;
  } else if (preset === 'docs-math') {
    target.value = 'browser';
    mode.value = 'full';
    selectedPlugins.value = new Set(['icons', 'math']);
    includeAscii.value = false;
    useNodeAutoload.value = false;
  } else if (preset === 'slim-flow') {
    target.value = 'node';
    mode.value = 'base';
    selectedDiagrams.value = new Set(['flowchart', 'sequence']);
    selectedPlugins.value = new Set();
    includeAscii.value = false;
    useNodeAutoload.value = false;
  }
}

const activePlugins = computed(() =>
  PLUGINS.filter(
    (p) =>
      selectedPlugins.value.has(p.id) &&
      (target.value === 'browser' || !BROWSER_ONLY_PLUGIN_IDS.has(p.id))
  )
);
const activeDiagrams = computed(() => DIAGRAMS.filter((d) => selectedDiagrams.value.has(d.id)));

const hasIcons = computed(() => selectedPlugins.value.has('icons'));
const hasInteractions = computed(
  () => mode.value !== 'max' && target.value === 'browser' && selectedPlugins.value.has('interactions')
);
const hasHandDrawn = computed(() => mode.value !== 'max' && selectedPlugins.value.has('hand-drawn'));
const hasElk = computed(() => mode.value !== 'max' && selectedPlugins.value.has('layout-elk'));
const hasTidyTree = computed(
  () => mode.value !== 'max' && selectedPlugins.value.has('layout-tidy-tree')
);
const autoloadEnabled = computed(
  () => mode.value !== 'max' && target.value === 'node' && useNodeAutoload.value && activePlugins.value.length > 0
);

const packageList = computed(() => {
  const rootPkg =
    mode.value === 'base'
      ? '@mermaid-js/mermaid-base'
      : mode.value === 'max'
        ? '@mermaid-js/mermaid-max'
        : 'mermaid';
  const pkgs: string[] = [rootPkg];
  if (mode.value === 'base') {
    for (const d of activeDiagrams.value) pkgs.push(d.pkg);
  }
  if (mode.value !== 'max') {
    for (const p of activePlugins.value) pkgs.push(p.pkg);
    if (autoloadEnabled.value) pkgs.push('@mermaid-js/plugin-autoload');
  }
  if (hasIcons.value) pkgs.push('@iconify-json/fa6-solid');
  return pkgs;
});

const installCommand = computed(() => {
  const list = packageList.value.join(' ');
  if (pm.value === 'npm') return `npm install ${list}`;
  if (pm.value === 'pnpm') return `pnpm add ${list}`;
  return `yarn add ${list}`;
});

const sampleDiagram = computed(() => {
  const firstId = mode.value === 'base' ? (activeDiagrams.value[0]?.id ?? 'flowchart') : 'flowchart';
  if (firstId === 'sequence') {
    return 'sequenceDiagram\\n  Alice->>Bob: Hello from Mermaid v13!\\n  Bob-->>Alice: Ready';
  }
  if (firstId === 'er') {
    return 'erDiagram\\n  USER ||--o{ ORDER : places';
  }
  if (firstId === 'json') {
    return 'json\\n{ "service": "api", "version": 13, "ready": true }';
  }
  if (hasIcons.value && (firstId === 'flowchart' || mode.value !== 'base')) {
    return 'flowchart LR\\n  A[fa:fa-rocket Build] --> B[fa:fa-check Ship]';
  }
  if (
    (mode.value === 'max' || selectedPlugins.value.has('math')) &&
    (firstId === 'flowchart' || mode.value !== 'base')
  ) {
    return 'flowchart LR\\n  A["$$E = mc^2$$"] --> B[SVG Math]';
  }
  return 'flowchart LR\\n  A[Start] --> B{Ready?}\\n  B -- Yes --> C[Ship]';
});

const tsSnippet = computed(() => {
  const lines: string[] = [];
  const isBase = mode.value === 'base';
  const isMax = mode.value === 'max';
  const isBrowser = target.value === 'browser';
  const pkgName = isMax ? '@mermaid-js/mermaid-max' : 'mermaid';

  const cfgLines: string[] = [];
  if (isBrowser && !isBase) cfgLines.push('  startOnLoad: false,');
  if (!isBrowser) cfgLines.push('  deterministic: true,');
  if (hasHandDrawn.value) cfgLines.push('  handDrawn: true,');
  if (hasElk.value) cfgLines.push("  layout: 'elk',");
  else if (hasTidyTree.value) cfgLines.push("  layout: 'tidy-tree',");
  if (hasInteractions.value && isBrowser) {
    cfgLines.push("  securityLevel: 'strict', // set 'loose' only if enabling JS click callbacks");
  }
  const hasConfig = cfgLines.length > 0;

  // 1. Imports
  if (isBase) {
    lines.push(
      hasConfig
        ? "import { createMermaid, type InitializeConfig } from '@mermaid-js/mermaid-base';"
        : "import { createMermaid } from '@mermaid-js/mermaid-base';"
    );
    if (includeAscii.value) {
      for (const d of activeDiagrams.value) {
        if (d.supportsAscii) {
          lines.push(
            `import { ${d.exportName} } from '${d.pkg}';`,
            `import { ascii as ${d.exportName}Ascii } from '${d.pkg}/ascii';`
          );
        } else {
          lines.push(`import { ${d.exportName} } from '${d.pkg}';`);
        }
      }
    }
  } else if (isBrowser) {
    lines.push(`import mermaid, { type InitializeConfig } from '${pkgName}';`);
  } else {
    lines.push(`import { createMermaid, type InitializeConfig } from '${pkgName}';`);
  }

  if (!isMax) {
    if (autoloadEnabled.value) {
      lines.push("import { autoload } from '@mermaid-js/plugin-autoload';");
    } else {
      for (const p of activePlugins.value) {
        lines.push(p.importStmt);
      }
    }
  }

  lines.push('');

  // 2. Instance creation (base or isolated server instance)
  const instanceName = 'mermaid';
  if (isBase) {
    lines.push('const mermaid = createMermaid({');
    lines.push('  diagrams: {');
    for (const d of activeDiagrams.value) {
      if (includeAscii.value && d.supportsAscii) {
        lines.push(`    ${d.id}: { ...${d.exportName}, ascii: ${d.exportName}Ascii },`);
      } else if (includeAscii.value) {
        lines.push(`    ${d.id}: ${d.exportName},`);
      } else {
        lines.push(`    ${d.id}: () => import('${d.pkg}'),`);
      }
    }
    lines.push('  },');
    lines.push('});');
    lines.push('');
  } else if (!isBrowser) {
    lines.push('const mermaid = createMermaid();');
    lines.push('');
  }

  // 3. Plugin & layout registration
  if (isMax) {
    // @mermaid-js/mermaid-max pre-registers all first-party plugins & layouts
  } else if (autoloadEnabled.value) {
    lines.push('// Auto-registers all Mermaid plugins & layouts declared in package.json:');
    lines.push('await autoload(mermaid);');
  } else if (activePlugins.value.length > 0) {
    const syms = activePlugins.value.map((p) => p.symbol).join(', ');
    lines.push(`await ${instanceName}.registerPlugins([${syms}]);`);
  }

  if (hasIcons.value) {
    lines.push(`${instanceName}.registerIconPacks([`);
    lines.push('  {');
    lines.push("    name: 'fa',");
    lines.push("    loader: () => import('@iconify-json/fa6-solid').then((m) => m.icons),");
    lines.push('  },');
    lines.push(']);');
  }

  if (autoloadEnabled.value || activePlugins.value.length > 0) {
    lines.push('');
  }

  // 4. Configuration
  if (hasConfig) {
    lines.push('const config: InitializeConfig = {');
    lines.push(...cfgLines);
    lines.push('};');
    lines.push(`${instanceName}.initialize(config);`);
    lines.push('');
  }

  // 5. Render / Mount call
  lines.push(`const source = \`${sampleDiagram.value.replace(/\\n/g, '\n')}\`;`);
  lines.push('');

  if (isBrowser) {
    lines.push("const container = document.querySelector<HTMLElement>('#diagram')!;");
    lines.push('// Mount keeps the diagram live (font loads, container resizes, bindFunctions):');
    lines.push(
      `const mounted = ${instanceName}.mount(container, source, { availableWidth: true });`
    );
    lines.push('await mounted.ready;');
  } else {
    lines.push(
      `const { svg, width, height, warnings } = await ${instanceName}.render('diagram', source);`
    );
    lines.push('console.log(`Rendered SVG (${width}x${height}), warnings: ${warnings.length}`);');
  }

  if (includeAscii.value) {
    const canAscii =
      !isBase || activeDiagrams.value.some((d) => d.supportsAscii);
    lines.push('');
    if (canAscii) {
      lines.push(
        `const { text } = await ${instanceName}.render('diagram-txt', source, { format: 'ascii' });`
      );
      lines.push('console.log(text);');
    } else {
      lines.push(
        '// Note: None of the currently selected diagrams support { format: "ascii" }.'
      );
    }
  }

  return lines.join('\n');
});

const installTokenLines = computed(
  () =>
    highlighter.codeToTokens(installCommand.value, {
      lang: 'bash',
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    }).tokens
);

const tsTokenLines = computed(
  () =>
    highlighter.codeToTokens(tsSnippet.value, {
      lang: 'typescript',
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    }).tokens
);

async function copyText(text: string, which: 'install' | 'code') {
  try {
    await navigator.clipboard.writeText(text);
    if (which === 'install') {
      copiedInstall.value = true;
      setTimeout(() => (copiedInstall.value = false), 1600);
    } else {
      copiedCode.value = true;
      setTimeout(() => (copiedCode.value = false), 1600);
    }
  } catch {
    // Clipboard unavailable
  }
}
</script>

<template>
  <section class="mp-u1" aria-label="Interactive Mermaid Package & Plugin Builder">
      <div class="mp-u1-head">
        <div>
          <h3 class="mp-u1-title">Set up Mermaid</h3>
          <p class="mp-u1-sub">
            Pick your environment and optional add-ons to get your install command and starter code.
          </p>
        </div>
        <div class="mp-u1-presets" role="group" aria-label="Quick presets">
          <button
            type="button"
            class="mp-pill"
            :class="{ active: activePreset === 'default' }"
            @click="applyPreset('default')"
          >
            Recommended
          </button>
          <button
            type="button"
            class="mp-pill"
            :class="{ active: activePreset === 'docs-math' }"
            @click="applyPreset('docs-math')"
          >
            Icons + Math
          </button>
          <button
            type="button"
            class="mp-pill"
            :class="{ active: activePreset === 'v12-parity' }"
            @click="applyPreset('v12-parity')"
          >
            All-in-One (Max)
          </button>
          <button
            type="button"
            class="mp-pill"
            :class="{ active: activePreset === 'slim-flow' }"
            @click="applyPreset('slim-flow')"
          >
            Minimal Server
          </button>
        </div>
      </div>

      <!-- Plain-English Environment & Package Choices -->
      <div class="mp-u1-choices">
        <div class="mp-u1-group">
          <div class="mp-u1-label">Where are you running Mermaid?</div>
          <div class="mp-u1-pair" role="radiogroup" aria-label="Runtime target">
            <button
              type="button"
              role="radio"
              class="mp-choice-card"
              :class="{ active: target === 'browser' }"
              :aria-checked="target === 'browser'"
              @click="target = 'browser'"
            >
              <span class="mp-choice-ico" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
                  <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
                  <path d="M2.5 7.5h15" />
                  <circle cx="5.5" cy="5.5" r="0.6" fill="currentColor" />
                  <circle cx="8" cy="5.5" r="0.6" fill="currentColor" />
                </svg>
              </span>
              <span class="mp-choice-copy">
                <strong>Browser / App</strong>
                <span>React, Vue, Svelte, HTML</span>
              </span>
            </button>

            <button
              type="button"
              role="radio"
              class="mp-choice-card"
              :class="{ active: target === 'node' }"
              :aria-checked="target === 'node'"
              @click="target = 'node'"
            >
              <span class="mp-choice-ico" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
                  <rect x="3" y="4" width="14" height="5" rx="1.5" />
                  <rect x="3" y="11" width="14" height="5" rx="1.5" />
                  <circle cx="6.2" cy="6.5" r="0.7" fill="currentColor" />
                  <circle cx="6.2" cy="13.5" r="0.7" fill="currentColor" />
                </svg>
              </span>
              <span class="mp-choice-copy">
                <strong>Server / CLI</strong>
                <span>Node.js, Workers, SSR</span>
              </span>
            </button>
          </div>
        </div>

        <div class="mp-u1-group">
          <div class="mp-u1-label">Which package tier fits best?</div>
          <div class="mp-u1-trio" role="radiogroup" aria-label="Package tier">
            <button
              type="button"
              role="radio"
              class="mp-choice-card"
              :class="{ active: mode === 'full' }"
              :aria-checked="mode === 'full'"
              @click="(mode = 'full'), (activePreset = null)"
            >
              <span class="mp-choice-ico" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M10 2.5l6.5 3.7v7.6L10 17.5l-6.5-3.7V6.2L10 2.5z" />
                  <path d="M10 10l6.5-3.8M10 10v7.5M10 10L3.5 6.2" />
                </svg>
              </span>
              <span class="mp-choice-copy">
                <strong>mermaid</strong>
                <span>All 34 diagrams, lazy-loaded</span>
              </span>
            </button>

            <button
              type="button"
              role="radio"
              class="mp-choice-card"
              :class="{ active: mode === 'max' }"
              :aria-checked="mode === 'max'"
              @click="(mode = 'max'), (activePreset = null)"
            >
              <span class="mp-choice-ico" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M10 2.5l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7L10 2.5z" />
                </svg>
              </span>
              <span class="mp-choice-copy">
                <strong>mermaid-max</strong>
                <span>All diagrams, plugins &amp; layouts</span>
              </span>
            </button>

            <button
              type="button"
              role="radio"
              class="mp-choice-card"
              :class="{ active: mode === 'base' }"
              :aria-checked="mode === 'base'"
              @click="(mode = 'base'), (activePreset = null)"
            >
              <span class="mp-choice-ico" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M4 13.5L10 17l6-3.5M4 10l6 3.5L16 10M10 3L4 6.5 10 10l6-3.5L10 3z" />
                </svg>
              </span>
              <span class="mp-choice-copy">
                <strong>mermaid-base</strong>
                <span>Pick only what you install</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- Base Diagram Picker -->
      <div v-if="mode === 'base'" class="mp-slim-box">
        <div class="mp-slim-head">
          <span class="mp-u1-label">
            Choose diagrams to install ({{ activeDiagrams.length }} selected)
          </span>
          <div class="mp-mini-actions">
            <button
              type="button"
              class="mp-text-btn"
              @click="selectedDiagrams = new Set(['flowchart', 'sequence', 'class', 'state', 'er'])"
            >
              Common 5
            </button>
            <button
              type="button"
              class="mp-text-btn"
              @click="selectedDiagrams = new Set(DIAGRAMS.map((d) => d.id))"
            >
              Select all
            </button>
            <button
              type="button"
              class="mp-text-btn"
              @click="selectedDiagrams = new Set(['flowchart'])"
            >
              Only Flowchart
            </button>
          </div>
        </div>
        <div class="mp-diag-wrap">
          <button
            v-for="d in DIAGRAMS"
            :key="d.id"
            type="button"
            class="mp-diag-pill"
            :class="{ active: selectedDiagrams.has(d.id) }"
            :aria-pressed="selectedDiagrams.has(d.id)"
            @click="toggleDiagram(d.id)"
          >
            <span class="mp-diag-mark">{{ selectedDiagrams.has(d.id) ? '✓' : '+' }}</span>
            <span>{{ d.label }}</span>
          </button>
        </div>
      </div>

      <!-- Mermaid Max: Included Capabilities + Optional Icon Pack -->
      <div v-if="mode === 'max'" class="mp-max-box">
        <div class="mp-max-head">
          <span class="mp-u1-label">Included out of the box in <code>@mermaid-js/mermaid-max</code></span>
          <span class="mp-max-badge">Pre-registered</span>
        </div>
        <div class="mp-max-chips">
          <span v-for="feat in MAX_INCLUDED_FEATURES" :key="feat" class="mp-max-chip">
            <span class="mp-max-check" aria-hidden="true">✓</span>
            <span>{{ feat }}</span>
          </span>
        </div>
        <button
          type="button"
          class="mp-switch-row mp-max-icon-toggle"
          :class="{ active: hasIcons }"
          :aria-pressed="hasIcons"
          @click="togglePlugin('icons')"
        >
          <span class="mp-feat-ico" aria-hidden="true">
            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M9 2.5l1.9 3.9 4.3.6-3.1 3 .7 4.3L9 12.2l-3.8 2.1.7-4.3-3.1-3 4.3-.6L9 2.5z" stroke-linejoin="round" />
            </svg>
          </span>
          <span class="mp-switch-text">
            <span class="mp-switch-title-row">
              <strong>Add Font Awesome icon pack</strong>
              <span class="mp-size-tag">@iconify-json/fa6-solid</span>
            </span>
            <span class="mp-switch-desc">
              Icons plugin is already registered — add this only if you want <code>fa:*</code> icons ready to use.
            </span>
          </span>
          <span class="mp-track" :class="{ on: hasIcons }" aria-hidden="true">
            <span class="mp-thumb" />
          </span>
        </button>
        <p v-if="target === 'node'" class="mp-max-note">
          Note: <code>htmlLabels</code> and <code>interactions</code> are browser-only. For lean server/CLI builds, <code>mermaid</code> or <code>@mermaid-js/mermaid-base</code> is recommended.
        </p>
      </div>

      <!-- Feature Toggles & Extra Layouts (only for mermaid & mermaid-base) -->
      <div v-else class="mp-u1-group">
        <div class="mp-u1-label-row">
          <span class="mp-u1-label">Optional features</span>
          <span class="mp-u1-hint">
            {{
              target === 'node'
                ? 'Showing server-compatible plugins — browser-only plugins are hidden'
                : 'Core ships with 0 dependencies — add only what you need'
            }}
          </span>
        </div>

        <div class="mp-switch-list">
          <button
            v-for="p in visibleExtensionPlugins"
            :key="p.id"
            type="button"
            class="mp-switch-row"
            :class="{ active: selectedPlugins.has(p.id) }"
            :aria-pressed="selectedPlugins.has(p.id)"
            @click="togglePlugin(p.id)"
          >
            <span class="mp-feat-ico" aria-hidden="true">
              <svg v-if="p.id === 'icons'" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M9 2.5l1.9 3.9 4.3.6-3.1 3 .7 4.3L9 12.2l-3.8 2.1.7-4.3-3.1-3 4.3-.6L9 2.5z" stroke-linejoin="round" />
              </svg>
              <svg v-else-if="p.id === 'math'" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M13.5 4H5l4.5 5L5 14h8.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg v-else-if="p.id === 'hand-drawn'" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M12.8 3.2l2 2L6.2 13.8 3.5 14.5l.7-2.7 8.6-8.6z" stroke-linejoin="round" />
              </svg>
              <svg v-else-if="p.id === 'interactions'" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M4.5 3.5l9 4.8-3.9 1.2-1.2 3.9-3.9-9.9z" stroke-linejoin="round" />
              </svg>
              <svg v-else viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M6.5 5.5L3 9l3.5 3.5M11.5 5.5L15 9l-3.5 3.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>

            <span class="mp-switch-text">
              <span class="mp-switch-title-row">
                <strong>{{ p.label }}</strong>
                <span class="mp-size-tag">{{ p.sizeHint }}</span>
              </span>
              <span class="mp-switch-desc">{{ p.description }}</span>
            </span>

            <span class="mp-track" :class="{ on: selectedPlugins.has(p.id) }" aria-hidden="true">
              <span class="mp-thumb" />
            </span>
          </button>
        </div>

        <div class="mp-layout-pair">
          <button
            v-for="p in LAYOUT_PLUGINS"
            :key="p.id"
            type="button"
            class="mp-layout-card"
            :class="{ active: selectedPlugins.has(p.id) }"
            :aria-pressed="selectedPlugins.has(p.id)"
            @click="togglePlugin(p.id)"
          >
            <div class="mp-layout-top">
              <strong>{{ p.label }}</strong>
              <span class="mp-track" :class="{ on: selectedPlugins.has(p.id) }" aria-hidden="true">
                <span class="mp-thumb" />
              </span>
            </div>
            <span class="mp-switch-desc">{{ p.description }}</span>
            <span class="mp-size-tag">{{ p.sizeHint }}</span>
          </button>
        </div>
      </div>

      <!-- Ready-to-Use Output -->
      <div class="mp-u1-output">
        <div class="mp-out-card">
          <div class="mp-out-bar">
            <div class="mp-out-left">
              <span class="mp-step-dot">1</span>
              <span class="mp-out-heading">Install</span>
              <div class="mp-pm-pills" role="tablist" aria-label="Package manager">
                <button
                  v-for="manager in (['npm', 'pnpm', 'yarn'] as const)"
                  :key="manager"
                  type="button"
                  role="tab"
                  class="mp-pm-pill"
                  :class="{ active: pm === manager }"
                  :aria-selected="pm === manager"
                  @click="pm = manager"
                >
                  {{ manager }}
                </button>
              </div>
            </div>
            <button
              type="button"
              class="mp-copy-pill"
              :class="{ copied: copiedInstall }"
              @click="copyText(installCommand, 'install')"
            >
              <svg
                v-if="copiedInstall"
                class="mp-copy-ico"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path d="M3.5 8.5l3 3 6-6.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg
                v-else
                class="mp-copy-ico"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <rect x="5.5" y="5.5" width="7.5" height="8" rx="1.4" />
                <path d="M10.5 5.5V3.9A1.4 1.4 0 0 0 9.1 2.5H4.4A1.4 1.4 0 0 0 3 3.9v5.7A1.4 1.4 0 0 0 4.4 11h1.1" />
              </svg>
              <span>{{ copiedInstall ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>
          <pre class="mp-code mp-code-wrap vp-code"><code
            ><template v-for="(line, lineIdx) in installTokenLines" :key="lineIdx"
              ><span v-for="(tok, tokIdx) in line" :key="tokIdx" :style="tok.htmlStyle">{{
                tok.content
              }}</span
              >{{ lineIdx < installTokenLines.length - 1 ? '\n' : '' }}</template
            ></code
          ></pre>
        </div>

        <div class="mp-out-card">
          <div class="mp-out-bar">
            <div class="mp-out-left">
              <span class="mp-step-dot">2</span>
              <span class="mp-out-heading">diagram.ts</span>
            </div>
            <div class="mp-out-right">
              <label class="mp-inline-check">
                <input v-model="includeAscii" type="checkbox" />
                <span>ASCII output</span>
              </label>
              <label
                v-if="mode !== 'max' && target === 'node' && activePlugins.length > 0"
                class="mp-inline-check"
              >
                <input v-model="useNodeAutoload" type="checkbox" />
                <span>Autoload</span>
              </label>
              <button
                type="button"
                class="mp-copy-pill"
                :class="{ copied: copiedCode }"
                @click="copyText(tsSnippet, 'code')"
              >
                <svg
                  v-if="copiedCode"
                  class="mp-copy-ico"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  aria-hidden="true"
                >
                  <path d="M3.5 8.5l3 3 6-6.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <svg
                  v-else
                  class="mp-copy-ico"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <rect x="5.5" y="5.5" width="7.5" height="8" rx="1.4" />
                  <path d="M10.5 5.5V3.9A1.4 1.4 0 0 0 9.1 2.5H4.4A1.4 1.4 0 0 0 3 3.9v5.7A1.4 1.4 0 0 0 4.4 11h1.1" />
                </svg>
                <span>{{ copiedCode ? 'Copied' : 'Copy code' }}</span>
              </button>
            </div>
          </div>
          <pre class="mp-code vp-code"><code
            ><template v-for="(line, lineIdx) in tsTokenLines" :key="lineIdx"
              ><span v-for="(tok, tokIdx) in line" :key="tokIdx" :style="tok.htmlStyle">{{
                tok.content
              }}</span
              >{{ lineIdx < tsTokenLines.length - 1 ? '\n' : '' }}</template
            ></code
          ></pre>
        </div>
      </div>
    </section>
</template>

<style scoped>
/* Guided Cards Setup Builder */
.mp-u1 {
  margin: 20px 0 28px;
  padding: 22px;
  border-radius: 14px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.mp-pill {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background-color 0.15s;
}

.mp-pill:hover {
  border-color: var(--vp-c-text-3);
  color: var(--vp-c-text-1);
}

.mp-pill.active {
  border-color: var(--vp-c-brand-1);
  background: rgba(224, 9, 95, 0.1);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

.mp-slim-box {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mp-slim-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mp-mini-actions {
  display: flex;
  gap: 12px;
}

.mp-text-btn {
  background: none;
  border: none;
  padding: 0;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--vp-c-brand-1);
  cursor: pointer;
}

.mp-text-btn:hover {
  text-decoration: underline;
}

.mp-diag-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mp-diag-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 0.75rem;
  cursor: pointer;
  transition: border-color 0.12s, background-color 0.12s, color 0.12s;
}

.mp-diag-pill:hover {
  border-color: var(--vp-c-text-3);
  color: var(--vp-c-text-1);
}

.mp-diag-pill.active {
  border-color: var(--vp-c-brand-1);
  background: rgba(224, 9, 95, 0.1);
  color: var(--vp-c-text-1);
  font-weight: 600;
}

.mp-diag-mark {
  font-weight: 700;
  color: var(--vp-c-brand-1);
}

/* Smooth Toggle Switch */
.mp-track {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: var(--vp-c-divider);
  flex-shrink: 0;
  transition: background-color 0.18s;
}

.mp-track.on {
  background: var(--vp-c-brand-1);
}

.mp-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
  transition: transform 0.18s;
}

.mp-track.on .mp-thumb {
  transform: translateX(14px);
}

/* Shared Output Cards */
.mp-u1-output {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mp-out-card {
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  overflow: hidden;
}

.mp-out-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.mp-out-left,
.mp-out-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mp-step-dot {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 0.72rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mp-out-heading {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.mp-pm-pills {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
}

.mp-pm-pill {
  padding: 2px 9px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.mp-pm-pill.active {
  background: var(--vp-c-text-1);
  color: var(--vp-c-bg);
}

.mp-copy-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 11px;
  border-radius: 7px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}

.mp-copy-ico {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}

.mp-copy-pill:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.mp-copy-pill.copied {
  border-color: #3fb950;
  color: #3fb950;
}

.mp-inline-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.76rem;
  color: var(--vp-c-text-2);
  cursor: pointer;
}

.mp-code {
  margin: 0 !important;
  padding: 13px 15px !important;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8rem;
  line-height: 1.58;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
}

.mp-code-wrap {
  white-space: pre-wrap;
  word-break: break-word;
}

.mp-u1-head {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mp-u1-title {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  font-size: 1.15rem !important;
  font-weight: 700 !important;
  color: var(--vp-c-text-1);
}

.mp-u1-sub {
  margin: 4px 0 0 !important;
  font-size: 0.86rem;
  line-height: 1.45;
  color: var(--vp-c-text-2);
}

.mp-u1-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mp-u1-choices {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mp-u1-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mp-u1-label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.mp-u1-label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.mp-u1-hint {
  font-size: 0.74rem;
  color: var(--vp-c-text-3);
}

.mp-u1-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.mp-u1-trio {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.mp-max-box {
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mp-max-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.mp-max-badge {
  font-family: var(--vp-font-family-mono);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(224, 9, 95, 0.1);
  color: var(--vp-c-brand-1);
}

.mp-max-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mp-max-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  font-size: 0.74rem;
  color: var(--vp-c-text-2);
}

.mp-max-check {
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

.mp-max-icon-toggle {
  margin-top: 2px;
}

.mp-max-note {
  margin: 0;
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--vp-c-text-3);
}

@media (max-width: 720px) {
  .mp-u1-trio {
    grid-template-columns: 1fr;
  }
}

.mp-choice-card {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

.mp-choice-card:hover {
  border-color: var(--vp-c-text-3);
}

.mp-choice-card.active {
  border-color: var(--vp-c-brand-1);
  background: rgba(224, 9, 95, 0.06);
  box-shadow: 0 0 0 1px rgba(224, 9, 95, 0.2);
}

.mp-choice-ico {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.mp-choice-card.active .mp-choice-ico {
  background: rgba(224, 9, 95, 0.12);
  color: var(--vp-c-brand-1);
}

.mp-choice-ico svg {
  width: 18px;
  height: 18px;
}

.mp-choice-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.mp-choice-copy strong {
  font-size: 0.86rem;
  color: var(--vp-c-text-1);
}

.mp-choice-copy span {
  font-size: 0.74rem;
  color: var(--vp-c-text-2);
}

.mp-switch-list {
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  overflow: hidden;
}

.mp-switch-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border: none;
  border-bottom: 1px solid var(--vp-c-divider);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s;
}

.mp-switch-row:last-child {
  border-bottom: none;
}

.mp-switch-row:hover {
  background: var(--vp-c-bg-soft);
}

.mp-switch-row.active {
  background: rgba(224, 9, 95, 0.045);
}

.mp-feat-ico {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.mp-switch-row.active .mp-feat-ico {
  background: rgba(224, 9, 95, 0.12);
  color: var(--vp-c-brand-1);
}

.mp-feat-ico svg {
  width: 16px;
  height: 16px;
}

.mp-switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.mp-switch-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mp-switch-title-row strong {
  font-size: 0.85rem;
  color: var(--vp-c-text-1);
}

.mp-switch-desc {
  font-size: 0.76rem;
  line-height: 1.38;
  color: var(--vp-c-text-2);
}

.mp-size-tag {
  font-family: var(--vp-font-family-mono);
  font-size: 0.68rem;
  color: var(--vp-c-text-3);
  background: var(--vp-c-bg-soft);
  padding: 1px 6px;
  border-radius: 999px;
}

.mp-layout-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.mp-layout-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

.mp-layout-card:hover {
  border-color: var(--vp-c-text-3);
}

.mp-layout-card.active {
  border-color: var(--vp-c-brand-1);
  background: rgba(224, 9, 95, 0.05);
}

.mp-layout-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  font-size: 0.85rem;
  color: var(--vp-c-text-1);
}

@media (max-width: 640px) {
  .mp-u1-pair,
  .mp-layout-pair {
    grid-template-columns: 1fr;
  }
}
</style>
