<script setup lang="ts">
import { useClipboard } from '@vueuse/core';
import { useData } from 'vitepress';
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import IconMdiCheck from '~icons/mdi/check';
import IconMdiContentCopy from '~icons/mdi/content-copy';
import { BRAND_LOGOS } from '../brandLogos.js';
import { enableFoldKeys, focusedFold, focusFold } from '../theme/foldKeyboard.js';
import { withSiteBase } from '../theme/siteBase.js';
import { usePlayground } from '../playground.js';
import siteData from '../../public/v13-demo/site-data.json' with { type: 'json' };
import DiagramGallery from './DiagramGallery.vue';
import { coreSizeLabel, detectedType, firstError, supportsAscii } from './homePlayground.js';
import { latestOnly } from './latestOnly.js';
import MermaidCodeEditor from './MermaidCodeEditor.vue';

const { isDark, frontmatter } = useData();

// ---------------------------------------------------------------------------
// 0. Hero Header & Install Command (Swiss Split Layout)
// ---------------------------------------------------------------------------
const isMermaidAiHero = computed(() => frontmatter.value?.showcase?.text === 'Starts Here');

const { copy: copyNpm, copied: copiedNpm } = useClipboard({ legacy: true });

// ---------------------------------------------------------------------------
// 1. Live Split Playground
// ---------------------------------------------------------------------------
interface PlaygroundSample {
  id: string;
  label: string;
  fileName: string;
  syntax: string;
  supportsAscii: boolean;
  code: string;
  typoCode: string;
}

const deploySource = `flowchart TD
  A[Push] --> B{Tests pass?}
  B -->|Yes| C[Deploy]
  B -->|No| D[Fix]`;

const SAMPLES: PlaygroundSample[] = [
  {
    id: 'flowchart',
    label: 'Flowchart',
    fileName: 'deploy.mmd',
    syntax: 'flowchart',
    supportsAscii: true,
    code: deploySource,
    typoCode: `flowchart TD
  A[Push] --> B{Tests pass?}
  B -->|Yes| C[Deploy]
  B -->|No|`,
  },
  {
    id: 'nested',
    syntax: 'embedded-diagrams',
    label: 'Nested',
    fileName: 'oauth-nested.mmd',
    supportsAscii: true,
    code: `flowchart LR
  Req([Request]) --> auth
  mermaid auth["OAuth Handshake"] {
    sequenceDiagram
      App->>IdP: Verify token
      IdP-->>App: Claims OK
  }
  auth --> Ship([Serve Response])`,
    typoCode: `flowchart LR
  Req([Request]) --> auth
  mermaid auth["OAuth Handshake"] {
    sequenceDiagram
      App->>
  }`,
  },
  {
    id: 'sequence',
    syntax: 'sequenceDiagram',
    label: 'Sequence',
    fileName: 'checkout.mmd',
    supportsAscii: true,
    code: `sequenceDiagram
  actor User
  participant App as Web App
  participant Pay as Billing API
  User->>App: Confirm order
  App->>Pay: POST /charges
  Pay-->>App: 201 Paid
  App-->>User: Receipt ready`,
    typoCode: `sequenceDiagram
  actor User
  participant App as Web App
  User->>`,
  },
  {
    id: 'json',
    syntax: 'json',
    label: 'JSON',
    fileName: 'manifest.json.mmd',
    supportsAscii: true,
    code: `json
{
  "service": "checkout",
  "engine": "mermaid-v13",
  "targets": ["browser", "node", "cli"],
  "deterministic": true
}`,
    typoCode: `json
{
  "service": "checkout",
  "targets": ["browser", "node"
}`,
  },
  {
    id: 'architecture',
    syntax: 'architecture',
    label: 'Architecture',
    fileName: 'cloud-edge.mmd',
    supportsAscii: true,
    code: `architecture-beta
  group edge(cloud)[Cloud Edge]
  service gw(internet)[Gateway] in edge
  service api(server)[Worker] in edge
  service db(database)[Primary DB] in edge
  service cache(disk)[KV Cache] in edge

  gw:R --> L:api
  api:B --> T:db
  api:T --> B:cache`,
    typoCode: `architecture-beta
  group edge(cloud)[Cloud Edge]
  service gw(internet)[Gateway] in missing_group
  gw:R --> L:api`,
  },
];

const {
  activeSample,
  source: playgroundSource,
  typoActive,
  select,
  toggleTypo,
} = usePlayground(SAMPLES);
const isStarter = computed(() =>
  activeSample.value.id === 'flowchart' && playgroundSource.value === activeSample.value.code
);
const outputFormat = ref<'svg' | 'ascii'>('svg');
const renderTimeMs = ref<string>('—');
const previewPending = ref(true);
const playgroundSvgRaw = ref('');
const playgroundAscii = ref('');
const playgroundError = ref<string | null>(null);
const liveDiag = ref<{ line: number; col: number; message: string } | null>(null);

// Whether the text in the editor has text output. It starts from the preset and is then asked
// of the edited text, which may be of another diagram type.
const asciiAvailable = ref(SAMPLES[0]!.supportsAscii);

// What the CDN entry loads before any diagram type, from the measured size table.
const coreSize = coreSizeLabel(siteData.size.v13);

function selectSample(sample: PlaygroundSample) {
  // The active preset again: the text stays, and so does what is known about it.
  if (sample === activeSample.value) return;
  select(sample);
  asciiAvailable.value = sample.supportsAscii;
  if (!sample.supportsAscii) outputFormat.value = 'svg';
}

function changePreset(event: Event) {
  selectSample(SAMPLES[(event.target as HTMLSelectElement).selectedIndex]!);
}

// ---------------------------------------------------------------------------
// 4. "What’s new in v13" — 3-Card Interactive Bento
// ---------------------------------------------------------------------------
// 4A. Click-to-Fold JSON / YAML
const foldFormat = ref<'json' | 'yaml'>('json');
const foldLiveSource = ref('');
const foldContainerEl = ref<HTMLElement | null>(null);

const FOLD_SOURCES: Record<'json' | 'yaml', string> = {
  json: `json
{
  "release": "13.0.0",
  "runtime": {
    "domFree": true,
    "dependencies": 0
  },
  "outputs": ["svg", "ascii"],
  "plugins": {
    "icons": "@mermaid-js/plugin-icons",
    "elk": "@mermaid-js/layout-elk"
  }
}`,
  yaml: `yaml
workflow: release-v13
on:
  push:
    branches: [main, develop]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps: [typecheck, test, build]`,
};

// The highlighter (Shiki and its grammars) loads after mount, so it is not part of the chunk
// every visit to the homepage waits for. Until then the source shows as plain text.
const highlightLive = shallowRef<typeof import('../liveCodeHighlight.js').highlightMermaidLive>();
const foldSource = computed(() => foldLiveSource.value || FOLD_SOURCES[foldFormat.value]);
const foldHighlightedDark = computed(() => highlightLive.value?.(foldSource.value, 'dark'));

// 4B. Diagrams Inside Diagrams
const nestedSvgRaw = ref('');
const NESTED_SHOWCASE = `flowchart LR
  Start([Checkout]) --> pay
  mermaid pay["Payment Flow"] {
    sequenceDiagram
      API->>Stripe: Charge
      Stripe-->>API: 200 OK
  }
  pay --> Done([Fulfill])`;

// 4C. Zero-Rerender CSS Variable Re-Theming
interface Swatch {
  name: string;
  dot: string;
  fill: string;
  border: string;
  line: string;
  text: string;
}

const SWATCHES: Swatch[] = [
  {
    name: 'Indigo',
    dot: '#6366f1',
    fill: '#eef2ff',
    border: '#4f46e5',
    line: '#6366f1',
    text: '#1e1b4b',
  },
  {
    name: 'Emerald',
    dot: '#10b981',
    fill: '#ecfdf5',
    border: '#059669',
    line: '#10b981',
    text: '#064e3b',
  },
  {
    name: 'Rose',
    dot: '#e0095f',
    fill: '#fff1f2',
    border: '#e0095f',
    line: '#e11d48',
    text: '#881337',
  },
  {
    name: 'Amber',
    dot: '#f59e0b',
    fill: '#fffbeb',
    border: '#d97706',
    line: '#d97706',
    text: '#78350f',
  },
  {
    name: 'Midnight',
    dot: '#38bdf8',
    fill: '#0f172a',
    border: '#38bdf8',
    line: '#38bdf8',
    text: '#f8fafc',
  },
];

const activeSwatch = ref<Swatch>(SWATCHES[0]!);
const themeSwitches = ref(0);
const themeRenderCalls = ref(0);
const themeSvgRaw = ref('');

const THEME_SHOWCASE = `flowchart LR
  Tokens([CSS Variables]) --> Fills[Node Fills]
  Tokens --> Lines{Borders & Edges}
  Fills --> Zero([0 Re-Renders])
  Lines --> Zero`;

const themeCssStyle = computed(() => ({
  '--mermaid-mainBkg': activeSwatch.value.fill,
  '--mermaid-primaryColor': activeSwatch.value.fill,
  '--mermaid-nodeBorder': activeSwatch.value.border,
  '--mermaid-primaryBorderColor': activeSwatch.value.border,
  '--mermaid-lineColor': activeSwatch.value.line,
  '--mermaid-nodeTextColor': activeSwatch.value.text,
  '--mermaid-primaryTextColor': activeSwatch.value.text,
}));

function pickSwatch(s: Swatch) {
  if (activeSwatch.value.name !== s.name) {
    activeSwatch.value = s;
    themeSwitches.value++;
  }
}

// ---------------------------------------------------------------------------
// 5. Terminal CLI Moment
// ---------------------------------------------------------------------------
interface CliTab {
  id: 'unicode' | 'ascii' | 'pipe';
  label: string;
  command: string;
  charset: 'unicode' | 'ascii';
  source: string;
}

const deployFile = 'data:text/plain;charset=utf-8,' + encodeURIComponent(deploySource);

const CLI_TABS: CliTab[] = [
  {
    id: 'unicode',
    label: 'Unicode',
    command: 'npx mermaid render deploy.mmd --format ascii',
    charset: 'unicode',
    source: deploySource,
  },
  {
    id: 'ascii',
    label: 'ASCII',
    command: 'npx mermaid render deploy.mmd --format ascii --charset ascii',
    charset: 'ascii',
    source: deploySource,
  },
  {
    id: 'pipe',
    label: 'Stdin',
    command:
      "printf 'sequenceDiagram\\n  Agent->>CLI: render\\n  CLI-->>Agent: diagram' | npx mermaid render --format ascii",
    charset: 'unicode',
    source: `sequenceDiagram
    Agent->>CLI: render
    CLI-->>Agent: diagram`,
  },
];

const activeCliTabId = ref<CliTab['id']>('unicode');
const cliOutput = ref('');
const activeCliTab = computed(
  () => CLI_TABS.find((t) => t.id === activeCliTabId.value) ?? CLI_TABS[0]!
);
const { copy: copyCliText, copied: copiedCli } = useClipboard({ legacy: true });
const copyCli = () => copyCliText(activeCliTab.value.command);

// ---------------------------------------------------------------------------
// Runtime Wiring (Client-side only, SSR-safe)
// ---------------------------------------------------------------------------
let renderSeq = 0;
let runPlayground: (() => Promise<void>) | undefined;
let runTerminal: (() => Promise<void>) | undefined;
let updateFoldMount: ((code: string) => Promise<void>) | undefined;
let renderNestedCard: (() => Promise<void>) | undefined;

onMounted(async () => {
  void import('../liveCodeHighlight.js').then(
    ({ highlightMermaidLive }) => {
      highlightLive.value = highlightMermaidLive;
    },
    () => {
      // The source stays readable as plain text.
    }
  );

  const [{ createMermaid }, { interactions }, { createLanguageService, LineIndex }] =
    await Promise.all([
      import('mermaid'),
      import('@mermaid-js/plugin-interactions'),
      import('@mermaid-js/language-service'),
    ]);

  // Language service for instant line:col diagnostics in the Hero Playground
  const langService = createLanguageService();
  const PRESET_TYPES = ['flowchart', 'sequence', 'architecture', 'json'];
  await langService.preload({ types: PRESET_TYPES });

  // Keep the editable preview reproducible from the source alone.
  const pgMermaid = createMermaid();
  pgMermaid.initialize({ startOnLoad: false });
  await pgMermaid.registerPlugins([interactions]);

  // Only errors are reported in the footer: a note or a warning does not make a diagram
  // that renders an invalid one.
  const diagnose = (text: string) => {
    try {
      const snap = langService.update('file:///playground.mmd', text);
      const firstErr = firstError(snap.diagnostics());
      if (firstErr) {
        const pos = new LineIndex(text).position(firstErr.range.start);
        liveDiag.value = {
          line: pos.line + 1,
          col: pos.column + 1,
          message: firstErr.message,
        };
      } else {
        liveDiag.value = null;
      }
    } catch {
      liveDiag.value = null;
    }
  };

  // The visitor can type any diagram type, not only the presets'. Its language support loads
  // the first time the type shows up, and the text is then checked again.
  const preloadedTypes = new Set<string>(PRESET_TYPES);
  const preloadLanguage = async (type: string) => {
    if (preloadedTypes.has(type)) return;
    preloadedTypes.add(type);
    try {
      await langService.preload({ types: [type] });
    } catch {
      preloadedTypes.delete(type);
      return;
    }
    // The text may have changed while the support loaded: check what the editor holds now.
    diagnose(playgroundSource.value);
  };

  runPlayground = async () => {
    const seq = ++renderSeq;
    const text = playgroundSource.value;

    // 1. Live synchronous language-service diagnostics
    diagnose(text);

    // 2. Render SVG or ASCII & time with performance.now()
    try {
      // Warm diagram chunk once if not yet loaded so timer reflects render speed
      await pgMermaid.parse(text);
      if (seq !== renderSeq) return;
      const type = detectedType(pgMermaid, text);
      if (type !== undefined) void preloadLanguage(type);
      asciiAvailable.value = supportsAscii(pgMermaid, text) ?? asciiAvailable.value;
      if (!asciiAvailable.value && outputFormat.value === 'ascii') {
        // The format watcher starts the SVG render.
        outputFormat.value = 'svg';
        return;
      }
      const t0 = performance.now();
      if (outputFormat.value === 'ascii') {
        const res = await pgMermaid.render(`pg-txt-${seq}`, text, {
          format: 'ascii',
          ascii: { charset: 'unicode', maxWidth: 68 },
        });
        const elapsed = performance.now() - t0;
        if (seq !== renderSeq) return;
        renderTimeMs.value = `${elapsed < 10 ? elapsed.toFixed(1) : Math.round(elapsed)} ms`;
        playgroundAscii.value = res.text;
        playgroundError.value = null;
      } else {
        const res = await pgMermaid.render(`pg-svg-${seq}`, text);
        const elapsed = performance.now() - t0;
        if (seq !== renderSeq) return;
        renderTimeMs.value = `${elapsed < 10 ? elapsed.toFixed(1) : Math.round(elapsed)} ms`;
        playgroundError.value = null;
        playgroundSvgRaw.value = res.svg;
      }
    } catch (err) {
      if (seq !== renderSeq) return;
      playgroundError.value = err instanceof Error ? err.message : String(err);
    } finally {
      if (seq === renderSeq) previewPending.value = false;
    }
  };

  // Warm up grammar chunk & JIT on initial load, then measure steady-state render timing
  await runPlayground();
  await runPlayground();

  // 4A: Click-to-fold JSON / YAML
  const foldMermaid = createMermaid();
  await foldMermaid.registerPlugins([interactions]);
  foldLiveSource.value = FOLD_SOURCES[foldFormat.value];
  let foldSeq = 0;
  const drawFold = async (text: string) => {
    const seq = ++foldSeq;
    foldLiveSource.value = text;
    foldMermaid.initialize({
      startOnLoad: false,
      theme: isDark.value ? 'redux-dark-color' : 'redux-color',
    });
    const res = await foldMermaid.render(`home-fold-${seq}`, text);
    if (seq !== foldSeq || !foldContainerEl.value) return;
    // The new markup replaces the toggle that was activated from the keyboard.
    const focused = focusedFold(foldContainerEl.value, document.activeElement);
    foldContainerEl.value.innerHTML = res.svg;
    res.bindFunctions?.(foldContainerEl.value, {
      source: text,
      rerender: (nextText: string) => drawFold(nextText),
    });
    // The fold toggles are bound to clicks only: make them reachable from the keyboard.
    enableFoldKeys(foldContainerEl.value);
    if (focused !== undefined) focusFold(foldContainerEl.value, focused);
  };
  await drawFold(FOLD_SOURCES[foldFormat.value]);
  updateFoldMount = (code: string) => drawFold(code);

  // 4B: Diagrams Inside Diagrams
  const nestedMermaid = createMermaid();
  const nestedRuns = latestOnly();
  renderNestedCard = async () => {
    // Switching the colour scheme twice starts two renders: only the newest one is shown.
    const isCurrent = nestedRuns.begin();
    nestedMermaid.initialize({
      startOnLoad: false,
      theme: isDark.value ? 'redux-dark-color' : 'redux-color',
    });
    const res = await nestedMermaid.render('home-nested', NESTED_SHOWCASE);
    if (isCurrent()) nestedSvgRaw.value = res.svg;
  };
  await renderNestedCard();

  // 4C: Zero-Rerender CSS Variable Re-Theming (rendered ONCE!)
  const cssThemeMermaid = createMermaid();
  cssThemeMermaid.initialize({ startOnLoad: false, theme: 'base' });
  const themedRes = await cssThemeMermaid.render('home-css-vars', THEME_SHOWCASE);
  themeRenderCalls.value = 1;
  themeSvgRaw.value = themedRes.svg;

  // Section 5: Terminal CLI ASCII Renderer
  const cliMermaid = createMermaid();
  cliMermaid.initialize({ startOnLoad: false, deterministic: true });
  const terminalRuns = latestOnly();
  runTerminal = async () => {
    // A slow render of the tab the visitor left must not replace the output of the new tab.
    const isCurrent = terminalRuns.begin();
    const tab = activeCliTab.value;
    const res = await cliMermaid.render(`home-cli-${tab.id}`, tab.source, {
      format: 'ascii',
      ascii: { charset: tab.charset, maxWidth: 72 },
    });
    if (isCurrent()) cliOutput.value = res.text;
  };
  await runTerminal();
});

watch(
  [activeSample, outputFormat, playgroundSource],
  ([sample, format], [previousSample, previousFormat], onCleanup) => {
    // Invalidate in-flight work immediately, even while waiting for typing to settle.
    renderSeq++;
    if (sample !== previousSample || format !== previousFormat) {
      previewPending.value = true;
      playgroundSvgRaw.value = '';
      playgroundAscii.value = '';
      playgroundError.value = null;
      renderTimeMs.value = '—';
      void runPlayground?.();
      return;
    }
    const timer = setTimeout(() => void runPlayground?.(), 110);
    onCleanup(() => clearTimeout(timer));
  }
);

watch(foldFormat, (fmt) => {
  void updateFoldMount?.(FOLD_SOURCES[fmt]);
});

watch(activeCliTabId, () => {
  void runTerminal?.();
});

watch(isDark, () => {
  void updateFoldMount?.(foldLiveSource.value || FOLD_SOURCES[foldFormat.value]);
  void renderNestedCard?.();
});
</script>

<template>
  <div class="hs-wrap">
    <!-- =================================================================== -->
    <!-- 0. HERO HEADER + LIVE STUDIO STAGE (ABOVE THE FOLD)                 -->
    <!-- =================================================================== -->
    <div class="hs-top-fold">
      <!-- Swiss 2-Column Asymmetric Grid -->
      <header class="hs-h-swiss">
        <a :href="withSiteBase('/v13/')" class="hs-h-kicker hs-h-swiss-kicker">
          <span class="hs-h-kicker-ver">Mermaid v13</span>
          <span>What’s new →</span>
        </a>

        <div class="hs-h-swiss-left">
          <h1 class="hs-h-title">
            <template v-if="isMermaidAiHero">
              Mermaid<br /><span class="hs-em-rose">Starts Here.</span>
            </template>
            <template v-else>
              Diagrams as code,<br />
              <span class="hs-em-rose">rendered anywhere.</span>
            </template>
          </h1>
        </div>

        <div class="hs-h-swiss-right">
          <p class="hs-h-body">{{ frontmatter.showcase.tagline }}</p>

          <div class="hs-h-bar">
            <a :href="withSiteBase('/intro/')" class="hs-h-cta-solid">Quickstart →</a>
            <a :href="withSiteBase('/syntax/all-examples')" class="hs-h-cta-outline">Browse examples →</a>
            <button
              type="button"
              class="hs-h-cmd"
              :aria-label="copiedNpm ? 'Copied' : 'Copy npm install mermaid'"
              :title="copiedNpm ? 'Copied' : 'Copy install command'"
              @click="copyNpm('npm install mermaid')"
            >
              <span class="hs-h-cmd-ps1">$</span>
              <code>npm install mermaid</code>
              <IconMdiContentCopy v-if="!copiedNpm" class="hs-h-cmd-ico" aria-hidden="true" />
              <IconMdiCheck v-else class="hs-h-cmd-ico is-copied" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <!-- 1. LIVE HERO STUDIO STAGE + FLOATING GLASS CODE CARD -->
      <section class="hs-e2-stage" aria-label="Interactive Mermaid v13 Playground">
      <div class="hs-e2-dock-row">
        <select class="hs-preset-select" aria-label="Diagram preset" :value="activeSample.id" @change="changePreset">
          <option v-for="s in SAMPLES" :key="s.id" :value="s.id">{{ s.label }}</option>
        </select>
        <div class="hs-e2-capsule hs-presets" role="group" aria-label="Diagram presets">
          <button
            v-for="s in SAMPLES"
            :key="s.id"
            type="button"
            class="hs-e2-pill"
            :class="{ active: activeSample.id === s.id }"
            :aria-pressed="activeSample.id === s.id"
            @click="selectSample(s)"
          >
            {{ s.label }}
          </button>
        </div>

        <div class="hs-e2-capsule">
          <button
            type="button"
            class="hs-e2-pill"
            :class="{ active: outputFormat === 'svg' }"
            :aria-pressed="outputFormat === 'svg'"
            @click="outputFormat = 'svg'"
          >
            SVG
          </button>
          <button
            type="button"
            class="hs-e2-pill"
            :class="{ active: outputFormat === 'ascii' }"
            :aria-pressed="outputFormat === 'ascii'"
            :disabled="!asciiAvailable"
            :title="
              asciiAvailable
                ? 'Render as Unicode / ASCII text'
                : 'This diagram type renders as SVG only'
            "
            @click="asciiAvailable && (outputFormat = 'ascii')"
          >
            ASCII
          </button>
          <span class="hs-e2-sep" />
          <span class="hs-e2-speed" title="Client-side render() duration">{{ renderTimeMs }}</span>
        </div>
      </div>

      <div class="hs-e2-body">
        <div class="hs-e2-card">
          <div class="hs-e2-card-head">
            <div class="hs-e2-card-title">
              <div class="hs-term-dots" aria-hidden="true">
                <span class="hs-tdot hs-tdot-r" />
                <span class="hs-tdot hs-tdot-y" />
                <span class="hs-tdot hs-tdot-g" />
              </div>
              <code>{{ activeSample.fileName }}</code>
            </div>
            <button type="button" class="hs-e2-err-toggle" @click="toggleTypo">
              {{ typoActive ? 'Restore code' : 'Try a typo' }}
            </button>
          </div>

          <div class="hs-le-scroll hs-le-dark hs-e2-editor">
            <MermaidCodeEditor
              v-model="playgroundSource"
              variant="stage"
              :line-numbers="true"
            />
          </div>

          <div class="hs-e2-card-foot" aria-live="polite" :class="{ 'is-err': Boolean(liveDiag || playgroundError) }">
            <template v-if="liveDiag">
              <span class="hs-dot hs-dot-err" />
              <span>Ln {{ liveDiag.line }}, Col {{ liveDiag.col }}: {{ liveDiag.message }}</span>
            </template>
            <template v-else-if="playgroundError">
              <span class="hs-dot hs-dot-err" />
              <span>{{ playgroundError }}</span>
            </template>
            <template v-else>
              <span class="hs-dot hs-dot-ok" />
              <span>{{ isStarter ? 'Try renaming “Deploy” on line 3' : 'Edit the code to update the diagram' }}</span>
              <a class="hs-syntax" :href="withSiteBase('/syntax/' + activeSample.syntax)">Syntax →</a>
            </template>
          </div>
        </div>

        <div class="hs-e2-canvas">
          <span v-if="previewPending" role="status">Rendering {{ activeSample.label }}…</span>
          <pre v-else-if="outputFormat === 'ascii'" class="hs-ascii-pre"><code>{{ playgroundAscii }}</code></pre>
          <div v-else class="hs-svg-target mermaid-diagram" v-html="playgroundSvgRaw" />
        </div>
      </div>
      </section>
    </div>

    <DiagramGallery />

    <section class="hs-eco-v2" aria-label="Platforms supporting Mermaid">
      <div class="hs-section-header">
        <h2 class="hs-h2">Works where you already write</h2>
        <p class="hs-sub">Find Mermaid support in your editor, docs or wiki.</p>
      </div>
      <div class="hs-v2-grid">
        <a
          v-for="brand in BRAND_LOGOS"
          :key="brand.id"
          :href="withSiteBase('/ecosystem/integrations-community#platform-' + brand.id)"
          class="hs-v2-cell"
        >
          <span class="hs-v2-well">
            <span class="hs-v2-icon" :style="brand.color ? { color: brand.color } : undefined"
              ><component :is="brand.icon" aria-hidden="true"
            /></span>
          </span>
          <span class="hs-v2-meta">
            <span class="hs-v2-name">{{ brand.name }}</span>
            <span class="hs-v2-tag">{{ brand.tag }}</span>
          </span>
        </a>
        <a
          :href="withSiteBase('/ecosystem/integrations-community')"
          class="hs-v2-cell hs-v2-cta"
        >
          <span class="hs-v2-well hs-v2-cta-well">+100</span>
          <span class="hs-v2-meta">
            <span class="hs-v2-name hs-v2-cta-title">Explore all →</span>
            <span class="hs-v2-tag">Plugins &amp; tools</span>
          </span>
        </a>
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- v13 highlights and interactive examples                             -->
    <!-- =================================================================== -->
    <section class="hs-bento-section" aria-label="Interactive v13 Capabilities">
      <div class="hs-section-header hs-section-row">
        <h2 class="hs-h2">What’s new in v13</h2>
        <a class="hs-card-link" :href="withSiteBase('/v13/')">Compare v12 and v13 →</a>
      </div>

      <div class="hs-s2-ledger" aria-label="Mermaid v13 Engine Highlights">
        <a :href="withSiteBase('/v13/#speed')" class="hs-s2-col">
          <div class="hs-s2-figure">Up to 100×</div>
          <div class="hs-s2-title">Faster rendering</div>
          <p class="hs-s2-desc">Compare v12 and v13 on the same diagrams.</p>
        </a>

        <a :href="withSiteBase('/config/usage')" class="hs-s2-col">
          <div class="hs-s2-figure">0 deps</div>
          <div class="hs-s2-title">DOM-free core</div>
          <p class="hs-s2-desc">Render in browsers, Node.js and workers.</p>
        </a>

        <a :href="withSiteBase('/config/packages')" class="hs-s2-col">
          <div class="hs-s2-figure">{{ coreSize }}</div>
          <div class="hs-s2-title">Gzipped core</div>
          <p class="hs-s2-desc">Load diagram types as you need them.</p>
        </a>

        <a :href="withSiteBase('/v13/#text-output')" class="hs-s2-col">
          <div class="hs-s2-figure">2 formats</div>
          <div class="hs-s2-title">SVG &amp; ASCII</div>
          <p class="hs-s2-desc">Render diagrams for the web or the terminal.</p>
        </a>
      </div>

      <div class="hs-bento-grid">
        <article class="hs-bento-card hs-card-glow">
          <div class="hs-bento-head">
            <h3 class="hs-h3">Nest diagrams</h3>
            <a :href="withSiteBase('/syntax/embedded-diagrams')" class="hs-card-link">Syntax →</a>
          </div>
          <p class="hs-card-copy">
            Show what happens inside a step. This checkout flow embeds a sequence diagram in the payment node.
          </p>
          <div
            class="hs-bento-canvas mermaid-diagram"
            v-html="nestedSvgRaw"
          />
        </article>

        <article
          class="hs-bento-card hs-card-glow-dynamic"
          :style="{ '--card-tint': activeSwatch.dot }"
        >
          <div class="hs-bento-head">
            <h3 class="hs-h3">Change themes instantly</h3>
            <span class="hs-render-counter">
              <span class="hs-rc-val">{{ themeRenderCalls }} render()</span>
              <span class="hs-rc-sep" aria-hidden="true" />
              <span class="hs-rc-swaps" :class="{ active: themeSwitches > 0 }">
                {{ themeSwitches }} {{ themeSwitches === 1 ? 'swap' : 'swaps' }}
              </span>
            </span>
          </div>
          <p class="hs-card-copy">
            Pick a color to update the diagram with CSS variables. The layout stays in place.
          </p>
          <div class="hs-sw-v3" role="group" aria-label="Color palette swatches">
            <div class="hs-sw-v3-dots">
              <button
                v-for="sw in SWATCHES"
                :key="sw.name"
                type="button"
                class="hs-sw-v3-dot"
                :class="{ active: activeSwatch.name === sw.name }"
                :style="{ '--sw': sw.dot }"
                :title="sw.name"
                :aria-label="sw.name"
                :aria-pressed="activeSwatch.name === sw.name"
                @click="pickSwatch(sw)"
              />
            </div>
            <div class="hs-sw-v3-readout">
              <span class="hs-sw-v3-name">{{ activeSwatch.name }}</span>
              <code class="hs-sw-v3-var">--mermaid-primaryColor: {{ activeSwatch.fill }}</code>
            </div>
          </div>
          <div
            class="hs-bento-canvas mermaid-diagram"
            :style="themeCssStyle"
            v-html="themeSvgRaw"
          />
        </article>

        <article class="hs-bento-card hs-bento-wide hs-card-glow">
          <div class="hs-bento-head">
            <h3 class="hs-h3">Explore JSON and YAML</h3>
            <div class="hs-wide-head-right">
              <span class="hs-inline-hint">
                Select <code>{{ foldFormat === 'json' ? 'runtime' : 'on' }}</code> or
                <code>{{ foldFormat === 'json' ? 'plugins' : 'jobs' }}</code> to fold
              </span>
              <div class="hs-seg" role="group" aria-label="Data format">
                <button
                  type="button"
                  class="hs-seg-btn"
                  :class="{ active: foldFormat === 'json' }"
                  @click="foldFormat = 'json'"
                >
                  JSON
                </button>
                <button
                  type="button"
                  class="hs-seg-btn"
                  :class="{ active: foldFormat === 'yaml' }"
                  @click="foldFormat = 'yaml'"
                >
                  YAML
                </button>
              </div>
            </div>
          </div>

          <div class="hs-fold-split">
            <pre class="hs-fold-code hs-fold-code-dark"><code v-if="foldHighlightedDark" v-html="foldHighlightedDark" /><code v-else>{{ foldSource }}</code></pre>
            <div
              ref="foldContainerEl"
              class="hs-bento-canvas hs-fold-canvas mermaid-diagram"
            />
          </div>
        </article>
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- 5. TERMINAL `npx mermaid render` MOMENT                             -->
    <!-- =================================================================== -->
    <section class="hs-cli-section" aria-label="Terminal ASCII CLI">
      <div class="hs-section-header">
        <h2 class="hs-h2">Diagrams in your terminal</h2>
        <p class="hs-sub">
          Render the opening flowchart as text. Try Unicode or ASCII, or pipe input directly into the CLI.
        </p>
        <div class="hs-cli-links">
          <a class="hs-card-link" :href="deployFile" download="deploy.mmd">
            Download deploy.mmd ↓
          </a>
          <a class="hs-card-link" :href="withSiteBase('/config/mermaidCLI')">CLI guide →</a>
        </div>
      </div>

      <div class="hs-terminal">
        <div class="hs-term-bar">
          <div class="hs-term-dots" aria-hidden="true">
            <span class="hs-tdot hs-tdot-r" />
            <span class="hs-tdot hs-tdot-y" />
            <span class="hs-tdot hs-tdot-g" />
          </div>
          <div class="hs-term-tabs" role="group" aria-label="CLI example">
            <button
              v-for="tab in CLI_TABS"
              :key="tab.id"
              type="button"
              class="hs-term-tab"
              :class="{ active: activeCliTabId === tab.id }"
              :aria-pressed="activeCliTabId === tab.id"
              @click="activeCliTabId = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
          <button type="button" class="hs-term-copy" @click="copyCli">
            {{ copiedCli ? 'Copied ✓' : 'Copy command' }}
          </button>
        </div>

        <div class="hs-term-body">
          <div class="hs-term-cmd">
            <span class="hs-term-ps1">$</span>
            <code>{{ activeCliTab.command }}</code>
          </div>
          <pre class="hs-term-out"><code>{{ cliOutput }}</code></pre>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hs-wrap {
  --hs-section-size: clamp(1.35rem, 4vw, 1.65rem);
  --hs-dot-grid: radial-gradient(var(--vp-c-divider) 1px, transparent 1px) 0 0 / 16px 16px;
  max-width: 1200px;
  margin: 0 auto;
  padding: 36px 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 60px;
}

/* Above-the-fold Hero + Studio Stage grouping */
.hs-top-fold {
  display: flex;
  flex-direction: column;
  gap: 38px;
}

/* Editorial Hero Primitives (Swiss grid, sharp 6px radii) */
.hs-h-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 0.76rem;
  line-height: 1.4;
  color: var(--vp-c-text-2);
  text-decoration: none;
  transition: color 0.15s;
}

.hs-h-kicker:hover {
  color: var(--vp-c-text-1);
}

.hs-h-kicker-ver {
  color: var(--vp-c-text-1);
  font-weight: 600;
}

.hs-h-title {
  margin: 0;
  font-size: clamp(2.25rem, 3.9vw, 3.15rem);
  font-weight: 650;
  line-height: 1.09;
  letter-spacing: -0.036em;
  color: var(--vp-c-text-1);
  font-feature-settings: 'cv02', 'cv03', 'cv04', 'cv11';
}

/* Swiss Rose: flat single-hue brand ink emphasis */
.hs-em-rose {
  color: #ff4785;
}

html:not(.dark) .hs-em-rose {
  color: #cf0856;
}

.hs-h-body {
  margin: 0;
  font-size: 1rem;
  line-height: 1.62;
  color: var(--vp-c-text-2);
  max-width: 520px;
}

.hs-h-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.hs-h-cta-solid {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 16px;
  border-radius: 6px;
  background: var(--vp-c-text-1);
  color: var(--vp-c-bg);
  border: 1px solid var(--vp-c-text-1);
  font-size: 0.86rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  text-decoration: none;
  transition: opacity 0.15s;
}

.hs-h-cta-solid:hover {
  opacity: 0.88;
  color: var(--vp-c-bg);
}

.hs-h-cta-outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 15px;
  border-radius: 6px;
  background: transparent;
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-divider);
  font-size: 0.86rem;
  font-weight: 500;
  letter-spacing: -0.01em;
  text-decoration: none;
  transition: border-color 0.15s, background-color 0.15s;
}

.hs-h-cta-outline:hover {
  border-color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
}

.hs-h-cmd {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-family: var(--vp-font-family-mono);
  font-size: 0.81rem;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

.hs-h-cmd:hover {
  border-color: var(--vp-c-text-3);
}

.hs-h-cmd-ps1 {
  color: var(--vp-c-text-2);
  user-select: none;
}

.hs-h-cmd-ico {
  width: 14px;
  height: 14px;
  color: var(--vp-c-text-2);
  margin-left: 2px;
  flex-shrink: 0;
  transition: color 0.15s;
}

.hs-h-cmd:hover .hs-h-cmd-ico {
  color: var(--vp-c-text-1);
}

.hs-h-cmd-ico.is-copied {
  color: #3fb950;
}

/* Swiss 2-Column Asymmetric Grid */
.hs-h-swiss {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  column-gap: 48px;
  row-gap: 12px;
  align-items: start;
  padding: 12px 0 4px;
}

.hs-h-swiss-kicker {
  grid-column: 1 / -1;
  justify-self: start;
}

.hs-h-swiss-left {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.hs-h-swiss-right {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  padding-top: 4px;
}

.hs-h-swiss-right .hs-h-body {
  max-width: none;
  font-size: 0.98rem;
  line-height: 1.56;
}

@media (max-width: 920px) {
  .hs-top-fold {
    gap: 28px;
  }

  .hs-h-swiss {
    grid-template-columns: 1fr;
    align-items: start;
    gap: 18px;
  }
}

/* 1. Live Hero Studio Stage + Shiki Overlay */
.hs-seg {
  display: inline-flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
}

.hs-seg-btn {
  padding: 4px 11px;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.hs-seg-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.hs-seg-btn.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.hs-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.hs-dot-ok {
  background: #3fb950;
}

.hs-dot-err {
  background: #f85149;
}

.hs-svg-target {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.hs-svg-target :deep(svg) {
  max-width: 100%;
  max-height: 100%;
  height: auto;
}

.hs-ascii-pre {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 0.78rem;
  line-height: 1.05;
  color: var(--vp-c-text-1);
  white-space: pre;
}

/* Playground editor */
.hs-le-scroll {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 200px;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(139, 148, 158, 0.3) transparent;
}

.hs-le-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.hs-le-scroll::-webkit-scrollbar-thumb {
  background: rgba(139, 148, 158, 0.3);
  border-radius: 999px;
}

.hs-le-dark {
  background: #0d1117;
  color: #e6edf3;
}

/* Floating Studio Stage + Glass Code Card */
.hs-e2-err-toggle {
  border: none;
  background: transparent;
  color: #79c0ff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.72rem;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.hs-e2-err-toggle:hover {
  text-decoration: underline;
}

.hs-e2-stage {
  position: relative;
  border-radius: 20px;
  border: 1px solid var(--vp-c-divider);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background:
    radial-gradient(circle at 72% 50%, rgba(255, 54, 112, 0.06), transparent 52%),
    var(--hs-dot-grid) var(--vp-c-bg-soft);
  overflow: hidden;
}

.hs-e2-dock-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hs-e2-capsule {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  box-shadow: 0 6px 18px -8px rgba(0, 0, 0, 0.25);
}

.hs-e2-pill {
  padding: 4px 12px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 0.77rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

.hs-e2-pill:hover:not(:disabled):not(.active) {
  color: var(--vp-c-text-1);
}

.hs-e2-pill:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.hs-e2-pill.active,
.hs-e2-pill.active:hover {
  background: var(--vp-c-text-1);
  color: var(--vp-c-bg);
}

.hs-e2-sep {
  width: 1px;
  height: 16px;
  background: var(--vp-c-divider);
  margin: 0 3px;
}

.hs-e2-speed {
  padding: 3px 10px;
  font-family: var(--vp-font-family-mono);
  font-size: 0.74rem;
  font-weight: 700;
  color: #047857;
}

.hs-e2-body {
  display: grid;
  grid-template-rows: 220px 366px;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
}

@media (min-width: 768px) {
  .hs-e2-body {
    grid-template-rows: 406px;
    grid-template-columns: min(410px, 47%) minmax(0, 1fr);
  }
}

.hs-e2-card {
  border-radius: 14px;
  border: 1px solid #30363d;
  background: rgba(13, 17, 23, 0.95);
  backdrop-filter: blur(14px);
  box-shadow: 0 8px 22px -10px rgba(0, 0, 0, 0.24);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.hs-e2-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 13px;
  background: rgba(22, 27, 34, 0.9);
  border-bottom: 1px solid #21262d;
}

.hs-e2-card-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hs-e2-card-title code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.75rem;
  color: #c9d1d9;
  background: none;
  padding: 0;
}

.hs-e2-editor {
  min-height: 195px;
  background: transparent;
}

.hs-e2-card-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 13px;
  border-top: 1px solid #21262d;
  background: rgba(22, 27, 34, 0.75);
  font-size: 0.73rem;
  color: #bbc6d3;
}

.hs-syntax {
  margin-left: auto;
  white-space: nowrap;
  color: #8bceff;
}

.hs-syntax:hover {
  text-decoration: underline;
}

.hs-e2-card-foot.is-err {
  background: rgba(248, 81, 73, 0.16);
  color: #ffa198;
}

.hs-e2-canvas {
  position: relative;
  min-height: 0;
  padding: 12px 20px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--vp-c-bg) 76%, transparent);
  border: 1px solid var(--vp-c-divider);
  display: flex;
  align-items: safe center;
  justify-content: safe center;
  overflow: auto;
}

/* Default SVG strokes are dark, even when the surrounding docs are dark. */
.dark .hs-e2-canvas:has(.hs-svg-target) {
  background: radial-gradient(#e4e4e7 1px, transparent 1px) 0 0 / 16px 16px #fff;
}

.dark .hs-e2-speed { color: #34d399; }

.hs-preset-select { display: none; }

@media (max-width: 767px) {
  .hs-e2-editor {
    min-height: 0;
  }

  .hs-e2-canvas {
    padding: 10px;
  }

  .hs-ascii-pre {
    font-size: 0.72rem;
  }

  .hs-wrap {
    padding: 10px 16px 16px;
    gap: 44px;
  }

  .hs-h-swiss {
    gap: 10px;
    padding: 4px 0 0;
  }

  .hs-h-swiss-right { gap: 12px; }
  .hs-h-swiss-right .hs-h-body { font-size: 0.94rem; line-height: 1.45; }
  .hs-h-title { font-size: clamp(1.88rem, 9.2vw, 2.25rem); }
  .hs-h-cmd, .hs-presets, .hs-e2-speed, .hs-e2-sep { display: none; }
  .hs-h-cta-solid, .hs-h-cta-outline { padding: 0 12px; }
  .hs-top-fold { gap: 18px; }
  .hs-e2-stage { padding: 10px; gap: 10px; border-radius: 16px; }
  .hs-e2-body { gap: 10px; }
  .hs-preset-select {
    display: block;
    appearance: auto;
    min-width: 0;
    max-width: 48%;
    height: 42px;
    padding: 0 8px;
    border-radius: 9px;
    background: var(--vp-c-bg);
    border: 1px solid var(--vp-c-divider);
    font-size: 0.83rem;
    font-weight: 600;
  }
  .hs-e2-pill { padding: 4px 9px; }
  .hs-e2-card-head { padding: 5px 10px; }
  .hs-e2-card-foot { padding: 5px 10px; font-size: 0.75rem; }
}

@media (max-width: 380px) {
  .hs-e2-card-title .hs-term-dots { display: none; }
  .hs-e2-card-title { min-width: 0; }
  .hs-e2-card-title code { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .hs-e2-card-head { gap: 6px; }
}

/* Performance and portability */
.hs-s2-ledger {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
  margin-bottom: 24px;
}

@media (max-width: 960px) {
  .hs-s2-ledger {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.hs-s2-col {
  padding: 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-right: 1px solid var(--vp-c-divider);
  text-decoration: none !important;
  transition: background-color 0.16s ease;
}

.hs-s2-col:last-child {
  border-right: none;
}

@media (max-width: 960px) {
  .hs-s2-col:nth-child(2) {
    border-right: none;
  }
  .hs-s2-col:nth-child(1),
  .hs-s2-col:nth-child(2) {
    border-bottom: 1px solid var(--vp-c-divider);
  }
}

.hs-s2-col:hover {
  background: var(--vp-c-bg-soft);
}

.hs-s2-figure {
  font-size: 2.15rem;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.035em;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}

.hs-s2-title {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.hs-s2-desc {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--vp-c-text-2);
}

.hs-s2-desc code {
  font-size: 0.76rem;
}

@media (max-width: 540px) {
  .hs-s2-col { padding: 16px 10px; gap: 4px; }
  .hs-s2-figure { font-size: clamp(1.25rem, 6vw, 1.65rem); }
  .hs-s2-title { font-size: 0.83rem; line-height: 1.35; }
  .hs-s2-desc { display: none; }
}

/* Integrations */
.hs-v2-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 1px;
  background: var(--vp-c-divider);
  border: 1px solid var(--vp-c-divider);
  border-radius: 16px;
  overflow: hidden;
}

@media (max-width: 1080px) {
  .hs-v2-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.hs-v2-cell {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 15px 14px;
  background: var(--vp-c-bg);
  text-decoration: none !important;
  transition: background-color 0.16s ease;
}

.hs-v2-cell:hover {
  background: var(--vp-c-bg-soft);
}

.hs-v2-well {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 0.16s ease, border-color 0.16s ease;
}

.hs-v2-cell:hover .hs-v2-well {
  transform: scale(1.06);
  border-color: var(--vp-c-brand-1);
}

.hs-v2-icon {
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--vp-c-text-1);
}

.hs-v2-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.hs-v2-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 3px;
}

.hs-v2-name {
  font-size: 0.86rem;
  font-weight: 650;
  line-height: 1.2;
  color: var(--vp-c-text-1);
}

.hs-v2-tag {
  font-size: 0.75rem;
  line-height: 1.35;
  color: var(--vp-c-text-2);
}

.hs-v2-cta {
  background: var(--vp-c-bg-soft);
}

.hs-v2-cta-well {
  font-family: var(--vp-font-family-mono);
  font-size: 0.73rem;
  font-weight: 800;
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-soft);
  background: var(--vp-c-brand-soft);
}

.hs-v2-cta-title {
  color: var(--vp-c-brand-1);
}

@media (max-width: 760px), (min-width: 1081px) and (max-width: 1199px) {
  .hs-v2-cell { padding: 12px 8px; gap: 7px; }
  .hs-v2-well { width: 32px; height: 32px; }
}

@media (max-width: 680px) {
  .hs-eco-v2 .hs-section-header {
    margin-bottom: 12px;
  }

  .hs-eco-v2 .hs-sub,
  .hs-v2-tag {
    display: none;
  }

  .hs-v2-cell {
    flex-direction: column;
    gap: 6px;
    padding: 10px 3px;
    text-align: center;
  }

  .hs-v2-well {
    height: 22px;
    background: transparent;
    border: none;
  }

  .hs-v2-name {
    font-size: 0.75rem;
  }
}

@media (max-width: 375px) {
  .hs-v2-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .hs-v2-cell {
    padding-block: 8px;
  }
}

/* 4. "What’s new in v13" — 3-Card Interactive Bento */
.hs-section-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 18px;
}

.hs-section-row {
  flex-flow: row wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.hs-h2 {
  margin: 0;
  font-size: var(--hs-section-size);
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.hs-sub {
  margin: 0;
  font-size: 0.96rem;
  color: var(--vp-c-text-2);
}

.hs-bento-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

@media (min-width: 860px) {
  .hs-bento-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hs-bento-wide {
    grid-column: 1 / -1;
  }
}

.hs-bento-card {
  padding: 20px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hs-card-glow {
  background-image: radial-gradient(
    circle at 0% 0%,
    rgba(255, 54, 112, 0.07),
    transparent 48%
  );
}

.hs-card-glow-dynamic {
  background-image: radial-gradient(
    circle at 0% 0%,
    color-mix(in srgb, var(--card-tint, #6366f1) 14%, transparent),
    transparent 52%
  );
  transition: background-image 0.2s ease;
}

.hs-bento-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.hs-h3 {
  margin: 2px 0 0 !important;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.hs-card-copy {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.hs-card-link {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.hs-card-link:hover {
  text-decoration: underline;
}

.hs-bento-canvas {
  flex: 1;
  min-height: 185px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--vp-c-divider);
  background: var(--hs-dot-grid) var(--vp-c-bg);
  display: flex;
  align-items: center;
  justify-content: safe center;
  overflow: auto;
}

.hs-bento-canvas :deep(svg) {
  max-width: 100%;
  max-height: 300px;
  height: auto;
}

.hs-fold-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

@media (min-width: 860px) {
  .hs-fold-split {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  }
}

.hs-fold-code {
  margin: 0;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid #30363d;
  background: #0d1117;
  color: #e6edf3;
  font-family: var(--vp-font-family-mono);
  font-size: 0.78rem;
  line-height: 1.55;
  overflow: auto;
  white-space: pre;
}

.hs-fold-code code {
  font: inherit;
  background: none;
  padding: 0;
}

.hs-fold-canvas :deep(.json-row) {
  cursor: pointer;
  pointer-events: bounding-box;
}

.hs-render-counter {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-mono);
  font-size: 0.7rem;
  line-height: 1.2;
  white-space: nowrap;
  flex-shrink: 0;
}

.hs-rc-val {
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.hs-rc-sep {
  width: 1px;
  height: 11px;
  background: var(--vp-c-divider);
}

.hs-rc-swaps {
  color: var(--vp-c-text-2);
  transition: color 0.2s;
}

.hs-rc-swaps.active {
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

/* Tactile Color Rings + Live CSS Variable Readout */
.hs-sw-v3 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 7px 11px;
  border-radius: 9px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
}

.hs-sw-v3-dots {
  display: flex;
  align-items: center;
  gap: 9px;
}

.hs-sw-v3-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: var(--sw);
  cursor: pointer;
  transition: transform 0.14s, box-shadow 0.14s;
}

.hs-sw-v3-dot:hover {
  transform: scale(1.12);
}

.hs-sw-v3-dot.active {
  box-shadow: 0 0 0 2px var(--vp-c-bg), 0 0 0 3.5px var(--sw);
}

.hs-sw-v3-readout {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.73rem;
}

.hs-sw-v3-name {
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.hs-sw-v3-var {
  font-family: var(--vp-font-family-mono);
  font-size: 0.7rem;
  color: var(--vp-c-text-2);
}

.hs-wide-head-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.hs-inline-hint {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 0.78rem;
  color: var(--vp-c-text-2);
}

/* Terminal */
.hs-cli-section {
  display: grid;
  align-items: center;
  gap: 32px;
  grid-template-columns: 1fr minmax(0, 1.35fr);
}

.hs-cli-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
}

.hs-cli-section .hs-section-header {
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 0;
}

@media (max-width: 900px) {
  .hs-cli-section { grid-template-columns: minmax(0, 1fr); gap: 18px; }
}

.hs-terminal {
  border-radius: 14px;
  border: 1px solid #2d333b;
  background: #0d1117;
  color: #e6edf3;
  overflow: hidden;
  box-shadow: 0 12px 28px -14px rgba(0, 0, 0, 0.45);
}

.hs-term-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  background: #161b22;
  border-bottom: 1px solid #2d333b;
}

.hs-term-dots {
  display: flex;
  gap: 6px;
}

.hs-tdot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
}

.hs-tdot-r {
  background: #ff5f56;
}

.hs-tdot-y {
  background: #ffbd2e;
}

.hs-tdot-g {
  background: #27c93f;
}

.hs-term-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hs-term-tab {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: #8b949e;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.hs-term-tab:hover {
  color: #e6edf3;
}

.hs-term-tab.active {
  background: #21262d;
  border-color: #30363d;
  color: #e6edf3;
}

.hs-term-copy {
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid #30363d;
  background: #21262d;
  color: #c9d1d9;
  font-size: 0.74rem;
  cursor: pointer;
}

.hs-term-copy:hover {
  border-color: #8b949e;
}

.hs-term-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hs-term-cmd {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 0.82rem;
  color: #79c0ff;
  overflow-x: auto;
}

.hs-term-ps1 {
  color: #3fb950;
  font-weight: 700;
  user-select: none;
}

.hs-term-out {
  display: flex;
  justify-content: safe center;
  margin: 0;
  padding: 14px 0 2px;
  border-top: 1px dashed #21262d;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8rem;
  line-height: 1.35;
  color: #e6edf3;
  overflow-x: auto;
  white-space: pre;
}

.hs-term-cmd code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 540px) {
  .hs-terminal .hs-term-dots { display: none; }
  .hs-term-bar { padding: 8px; gap: 4px; }
  .hs-term-tabs { gap: 2px; }
  .hs-term-tab, .hs-term-copy { padding: 5px 6px; }
  .hs-term-body { padding: 14px 12px; }
  .hs-term-cmd, .hs-term-out { font-size: 0.75rem; }
  .hs-fold-code {
    padding: 12px;
    font-size: 0.72rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}
</style>
