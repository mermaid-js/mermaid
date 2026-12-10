<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { BRAND_LOGOS, renderBrandSvg } from '../brandLogos.js';
import { highlightMermaidLive } from '../liveCodeHighlight.js';
import { withSiteBase } from '../theme/siteBase.js';

const { isDark, frontmatter } = useData();

// ---------------------------------------------------------------------------
// 0. Hero Header & Install Command (Swiss Split Layout)
// ---------------------------------------------------------------------------
const isMermaidAiHero = computed(() => frontmatter.value?.hero?.text === 'Starts Here');

const copiedNpm = ref(false);
async function copyNpm(cmd = 'npm install mermaid') {
  try {
    await navigator.clipboard.writeText(cmd);
    copiedNpm.value = true;
    setTimeout(() => (copiedNpm.value = false), 1500);
  } catch {
    // Clipboard unavailable
  }
}

// ---------------------------------------------------------------------------
// 1. Live Split Playground
// ---------------------------------------------------------------------------
interface PlaygroundSample {
  id: string;
  label: string;
  fileName: string;
  supportsAscii: boolean;
  code: string;
  typoCode: string;
}

const SAMPLES: PlaygroundSample[] = [
  {
    id: 'flowchart',
    label: 'Flowchart',
    fileName: 'edge-cache.mmd',
    supportsAscii: true,
    code: `flowchart LR
  Client([Browser]) --> Edge{Cache Hit?}
  Edge -- Yes --> Fast[2 ms Response]
  Edge -- No --> API[API Service]
  API --> DB[(Postgres)]
  DB --> Fast`,
    typoCode: `flowchart LR
  Client([Browser]) --> Edge{Cache Hit?}
  Edge -- Yes --> Fast[2 ms Response]
  Edge -- No -->`,
  },
  {
    id: 'nested',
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
    label: 'JSON / YAML',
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
    label: 'Architecture',
    fileName: 'cloud-edge.mmd',
    supportsAscii: false,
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

const activeSampleId = ref('flowchart');
const playgroundSource = ref(SAMPLES[0]!.code);
const outputFormat = ref<'svg' | 'ascii'>('svg');
const renderTimeMs = ref<string>('—');
const playgroundSvgRaw = ref('');
const playgroundAscii = ref('');
const playgroundError = ref<string | null>(null);
const liveDiag = ref<{ line: number; col: number; message: string } | null>(null);
const typoActive = ref(false);

const highlightedDark = computed(() => highlightMermaidLive(playgroundSource.value, 'dark'));
const sourceLineCount = computed(() => playgroundSource.value.split('\n').length);

const activeSample = computed(
  () => SAMPLES.find((s) => s.id === activeSampleId.value) ?? SAMPLES[0]!
);

function selectSample(sample: PlaygroundSample) {
  activeSampleId.value = sample.id;
  typoActive.value = false;
  if (!sample.supportsAscii && outputFormat.value === 'ascii') {
    outputFormat.value = 'svg';
  }
  playgroundSource.value = sample.code;
}

function toggleTypoDemo() {
  if (typoActive.value) {
    typoActive.value = false;
    playgroundSource.value = activeSample.value.code;
  } else {
    typoActive.value = true;
    playgroundSource.value = activeSample.value.typoCode;
  }
}

// ---------------------------------------------------------------------------
// 4. "New in the v13 Engine" — 3-Card Interactive Bento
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

const foldHighlightedDark = computed(() =>
  highlightMermaidLive(foldLiveSource.value || FOLD_SOURCES[foldFormat.value], 'dark')
);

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

const CLI_TABS: CliTab[] = [
  {
    id: 'unicode',
    label: 'Unicode Box-Drawing',
    command: 'npx mermaid render pipeline.mmd --format ascii',
    charset: 'unicode',
    source: `flowchart LR
    Commit[git push] --> Test{CI Green?}
    Test -- Yes --> Prod[Deploy]
    Test -- No --> Alert[Notify]`,
  },
  {
    id: 'ascii',
    label: 'Pure 7-Bit ASCII',
    command: 'npx mermaid render pipeline.mmd --format ascii --charset ascii',
    charset: 'ascii',
    source: `flowchart LR
    Commit[git push] --> Test{CI Green?}
    Test -- Yes --> Prod[Deploy]
    Test -- No --> Alert[Notify]`,
  },
  {
    id: 'pipe',
    label: 'Stdin / AI Agent Pipe',
    command:
      "echo 'sequenceDiagram\\n  Agent->>CLI: render --format ascii\\n  CLI-->>Agent: stdout diagram' | npx mermaid render --format ascii",
    charset: 'unicode',
    source: `sequenceDiagram
    Agent->>CLI: render --format ascii
    CLI-->>Agent: stdout diagram`,
  },
];

const activeCliTabId = ref<CliTab['id']>('unicode');
const cliOutput = ref('');
const copiedCli = ref(false);

const activeCliTab = computed(
  () => CLI_TABS.find((t) => t.id === activeCliTabId.value) ?? CLI_TABS[0]!
);

async function copyCli() {
  try {
    await navigator.clipboard.writeText(activeCliTab.value.command);
    copiedCli.value = true;
    setTimeout(() => (copiedCli.value = false), 1500);
  } catch {
    // Clipboard unavailable
  }
}

// ---------------------------------------------------------------------------
// Runtime Wiring (Client-side only, SSR-safe)
// ---------------------------------------------------------------------------
let runPlayground: (() => Promise<void>) | undefined;
let runTerminal: (() => Promise<void>) | undefined;
let updateFoldMount: ((code: string) => Promise<void>) | undefined;
let renderNestedCard: (() => Promise<void>) | undefined;
let cleanupFns: (() => void)[] = [];
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(async () => {
  const [{ createMermaid }, { interactions }, { createLanguageService, LineIndex }] =
    await Promise.all([
      import('mermaid'),
      import('@mermaid-js/plugin-interactions'),
      import('@mermaid-js/language-service'),
    ]);

  // Language service for instant line:col diagnostics in the Hero Playground
  const langService = createLanguageService();
  await langService.preload({
    types: ['flowchart', 'sequence', 'architecture', 'json'],
  });

  const pgMermaid = createMermaid();
  await pgMermaid.registerExternalDiagrams([interactions]);

  let renderSeq = 0;
  runPlayground = async () => {
    const seq = ++renderSeq;
    const text = playgroundSource.value;

    // 1. Live synchronous language-service diagnostics
    try {
      const snap = langService.update('file:///playground.mmd', text);
      const diags = snap.diagnostics();
      const firstErr = diags.find((d) => d.severity === 'error') ?? diags[0];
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

    // 2. Render SVG or ASCII & time with performance.now()
    const theme = isDark.value ? 'redux-dark-color' : 'redux-color';
    pgMermaid.initialize({
      startOnLoad: false,
      theme,
    });

    try {
      // Warm diagram chunk once if not yet loaded so timer reflects render speed
      await pgMermaid.parse(text);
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
    }
  };

  // Warm up grammar chunk & JIT on initial load, then measure steady-state render timing
  await runPlayground();
  await runPlayground();

  // 4A: Click-to-fold JSON / YAML
  const foldMermaid = createMermaid();
  await foldMermaid.registerExternalDiagrams([interactions]);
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
    foldContainerEl.value.innerHTML = res.svg;
    res.bindFunctions?.(foldContainerEl.value, {
      source: text,
      rerender: (nextText: string) => drawFold(nextText),
    });
  };
  await drawFold(FOLD_SOURCES[foldFormat.value]);
  updateFoldMount = (code: string) => drawFold(code);

  // 4B: Diagrams Inside Diagrams
  const nestedMermaid = createMermaid();
  renderNestedCard = async () => {
    nestedMermaid.initialize({
      startOnLoad: false,
      theme: isDark.value ? 'redux-dark-color' : 'redux-color',
    });
    const res = await nestedMermaid.render('home-nested', NESTED_SHOWCASE);
    nestedSvgRaw.value = res.svg;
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
  runTerminal = async () => {
    const tab = activeCliTab.value;
    const res = await cliMermaid.render(`home-cli-${tab.id}`, tab.source, {
      format: 'ascii',
      ascii: { charset: tab.charset, maxWidth: 72 },
    });
    cliOutput.value = res.text;
  };
  await runTerminal();
});

watch([playgroundSource, outputFormat], () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void runPlayground?.();
  }, 110);
});

watch(foldFormat, (fmt) => {
  void updateFoldMount?.(FOLD_SOURCES[fmt]);
});

watch(activeCliTabId, () => {
  void runTerminal?.();
});

watch(isDark, () => {
  void runPlayground?.();
  void updateFoldMount?.(foldLiveSource.value || FOLD_SOURCES[foldFormat.value]);
  void renderNestedCard?.();
});

onBeforeUnmount(() => {
  clearTimeout(debounceTimer);
  for (const fn of cleanupFns) fn();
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
          <span class="hs-h-kicker-ver">v13.0</span>
          <span class="hs-h-kicker-div" aria-hidden="true">/</span>
          <span>DOM-free engine · Up to 100× faster →</span>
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
          <p class="hs-h-body">
            <template v-if="isMermaidAiHero">{{ frontmatter.hero.tagline }}</template>
            <template v-else>
              Write, review, and generate diagrams as plain text in your repo. Render crisp SVG or
              terminal ASCII across browsers, servers, and the CLI.
            </template>
          </p>

          <div class="hs-h-bar">
            <a :href="withSiteBase('/intro/')" class="hs-h-cta-solid">Quickstart →</a>
            <a :href="withSiteBase('/config/usage')" class="hs-h-cta-outline">Install &amp; JS API</a>
            <button
              type="button"
              class="hs-h-cmd"
              :title="copiedNpm ? 'Copied' : 'Copy install command'"
              @click="copyNpm('npm install mermaid')"
            >
              <span class="hs-h-cmd-ps1">$</span>
              <code>npm install mermaid</code>
              <svg
                v-if="!copiedNpm"
                class="hs-h-cmd-ico"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                <path d="M3.5 10.5H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" />
              </svg>
              <svg
                v-else
                class="hs-h-cmd-ico is-copied"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path d="M3 8.5l3.2 3.2L13 4.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <!-- 1. LIVE HERO STUDIO STAGE + FLOATING GLASS CODE CARD -->
      <section class="hs-e2-stage" aria-label="Interactive Mermaid v13 Playground">
      <div class="hs-e2-dock-row">
        <div class="hs-e2-capsule" role="tablist" aria-label="Diagram presets">
          <button
            v-for="s in SAMPLES"
            :key="s.id"
            type="button"
            role="tab"
            class="hs-e2-pill"
            :class="{ active: activeSampleId === s.id }"
            :aria-selected="activeSampleId === s.id"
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
            @click="outputFormat = 'svg'"
          >
            SVG
          </button>
          <button
            type="button"
            class="hs-e2-pill"
            :class="{ active: outputFormat === 'ascii' }"
            :disabled="!activeSample.supportsAscii"
            :title="
              activeSample.supportsAscii
                ? 'Render as Unicode / ASCII text'
                : 'Architecture renders as SVG'
            "
            @click="activeSample.supportsAscii && (outputFormat = 'ascii')"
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
            <button type="button" class="hs-e2-err-toggle" @click="toggleTypoDemo">
              {{ typoActive ? '↺ Fix' : '⚡ Test LSP' }}
            </button>
          </div>

          <div class="hs-le-scroll hs-le-dark hs-e2-editor">
            <div
              v-if="liveDiag && liveDiag.line <= sourceLineCount"
              class="hs-le-err-band"
              :style="{ top: `${16 + (liveDiag.line - 1) * 21}px` }"
            />
            <div class="hs-le-gutter" aria-hidden="true">
              <span
                v-for="n in sourceLineCount"
                :key="`ln-${n}`"
                class="hs-le-ln"
                :class="{ 'is-err': liveDiag?.line === n }"
              >
                {{ n }}
              </span>
            </div>
            <div class="hs-le-overlay">
              <pre class="hs-le-layer hs-le-pre" aria-hidden="true"><code v-html="highlightedDark" /></pre>
              <textarea
                v-model="playgroundSource"
                class="hs-le-layer hs-le-ta"
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                aria-label="Editable Mermaid diagram source"
              />
            </div>
          </div>

          <div class="hs-e2-card-foot" :class="{ 'is-err': Boolean(liveDiag || playgroundError) }">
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
              <span>Edit code live · <code>@mermaid-js/language-service</code></span>
            </template>
          </div>
        </div>

        <div class="hs-e2-canvas">
          <pre v-if="outputFormat === 'ascii'" class="hs-ascii-pre"><code>{{ playgroundAscii }}</code></pre>
          <div
            v-else
            class="hs-svg-target mermaid-diagram"
            v-html="playgroundSvgRaw"
          />
        </div>
      </div>
      </section>
    </div>

    <!-- =================================================================== -->
    <!-- 2. ARCHITECTURAL SPEC STRIP                                         -->
    <!-- =================================================================== -->
    <section class="hs-s2-ledger" aria-label="Mermaid v13 Engine Highlights">
      <a :href="withSiteBase('/v13/#speed')" class="hs-s2-col">
        <div class="hs-s2-head">
          <span class="hs-s2-idx">01 / THROUGHPUT</span>
          <span class="hs-s2-up">↗</span>
        </div>
        <div class="hs-s2-figure">Up to 100×</div>
        <div class="hs-s2-title">Faster rendering</div>
        <p class="hs-s2-desc">~1.8 ms median flowchart render in the new v13 layout engine.</p>
      </a>

      <a :href="withSiteBase('/config/usage')" class="hs-s2-col">
        <div class="hs-s2-head">
          <span class="hs-s2-idx">02 / PORTABILITY</span>
          <span class="hs-s2-up">↗</span>
        </div>
        <div class="hs-s2-figure">0 deps</div>
        <div class="hs-s2-title">DOM-free core</div>
        <p class="hs-s2-desc">Identical deterministic output across Browser, Node, Bun, Deno &amp; Workers.</p>
      </a>

      <a :href="withSiteBase('/config/packages')" class="hs-s2-col">
        <div class="hs-s2-head">
          <span class="hs-s2-idx">03 / FOOTPRINT</span>
          <span class="hs-s2-up">↗</span>
        </div>
        <div class="hs-s2-figure">~1 KB</div>
        <div class="hs-s2-title">CDN entry loader</div>
        <p class="hs-s2-desc">Grammars load lazily on demand, plus standalone <code>mermaid-slim</code>.</p>
      </a>

      <a :href="withSiteBase('/syntax/all-examples')" class="hs-s2-col">
        <div class="hs-s2-head">
          <span class="hs-s2-idx">04 / GRAMMARS</span>
          <span class="hs-s2-up">↗</span>
        </div>
        <div class="hs-s2-figure">35+ types</div>
        <div class="hs-s2-title">SVG &amp; terminal ASCII</div>
        <p class="hs-s2-desc">Flowcharts, sequence, architecture, interactive JSON/YAML &amp; nested blocks.</p>
      </a>
    </section>

    <!-- =================================================================== -->
    <!-- 3. "WORKS WHERE YOU ALREADY WRITE" — 6×2 BENTO MATRIX               -->
    <!-- =================================================================== -->
    <section class="hs-eco-v2" aria-label="Platforms supporting Mermaid">
      <div class="hs-v2-head">
        <span class="hs-eco-label">Works where you already write</span>
        <span class="hs-v2-sub">Built-in native rendering and official plugins across docs, IDEs &amp; wikis</span>
      </div>
      <div class="hs-v2-grid">
        <a
          v-for="brand in BRAND_LOGOS"
          :key="brand.id"
          :href="withSiteBase('/ecosystem/integrations-community')"
          class="hs-v2-cell"
        >
          <span class="hs-v2-well">
            <span class="hs-v2-icon" v-html="renderBrandSvg(brand, 'eco')" />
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
            <span class="hs-v2-tag">Plugins, CLIs &amp; more</span>
          </span>
        </a>
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- 4. "NEW IN THE V13 ENGINE" — 3-CARD INTERACTIVE BENTO               -->
    <!-- =================================================================== -->
    <section class="hs-bento-section" aria-label="Interactive v13 Capabilities">
      <div class="hs-section-header">
        <h2 class="hs-h2">New in the v13 Engine</h2>
        <p class="hs-sub">Composable blocks, zero-rerender CSS theming, and interactive data diagrams.</p>
      </div>

      <div class="hs-bento-grid">
        <article class="hs-bento-card hs-card-glow">
          <div class="hs-bento-head">
            <div>
              <div class="hs-eyebrow">Composable Blocks</div>
              <h3 class="hs-h3">Diagrams Inside Diagrams</h3>
            </div>
            <a :href="withSiteBase('/syntax/embedded-diagrams')" class="hs-card-link">Syntax →</a>
          </div>
          <p class="hs-card-copy">
            Embed a <code>sequenceDiagram</code>, <code>erDiagram</code>, or <code>json</code> tree
            directly inside a flowchart or state node with <code>mermaid id { … }</code>.
          </p>
          <div
            class="hs-bento-canvas hs-canvas-grid mermaid-diagram"
            v-html="nestedSvgRaw"
          />
        </article>

        <article
          class="hs-bento-card hs-card-glow-dynamic"
          :style="{ '--card-tint': activeSwatch.dot }"
        >
          <div class="hs-bento-head">
            <div>
              <div class="hs-eyebrow" :style="{ color: activeSwatch.dot }">CSS Custom Properties</div>
              <h3 class="hs-h3">Re-Theme with Zero Re-Renders</h3>
            </div>
            <span class="hs-render-counter">
              <span class="hs-rc-val">{{ themeRenderCalls }} render()</span>
              <span class="hs-rc-sep" aria-hidden="true" />
              <span class="hs-rc-swaps" :class="{ active: themeSwitches > 0 }">
                {{ themeSwitches }} {{ themeSwitches === 1 ? 'swap' : 'swaps' }}
              </span>
            </span>
          </div>
          <p class="hs-card-copy">
            v13 binds colors to <code>--mermaid-*</code> CSS variables so dark mode and brand tokens
            apply instantaneously without re-running layout.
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
                @click="pickSwatch(sw)"
              />
            </div>
            <div class="hs-sw-v3-readout">
              <span class="hs-sw-v3-name">{{ activeSwatch.name }}</span>
              <code class="hs-sw-v3-var">--mermaid-primaryColor: {{ activeSwatch.dot }}</code>
            </div>
          </div>
          <div
            class="hs-bento-canvas hs-canvas-grid mermaid-diagram"
            :style="themeCssStyle"
            v-html="themeSvgRaw"
          />
        </article>

        <article class="hs-bento-card hs-bento-wide hs-card-glow">
          <div class="hs-bento-head">
            <div>
              <div class="hs-eyebrow">Interactive Data Diagrams</div>
              <h3 class="hs-h3">Paste JSON or YAML — Click Any Row to Fold</h3>
            </div>
            <div class="hs-wide-head-right">
              <span class="hs-inline-hint">
                Click <code>{{ foldFormat === 'json' ? 'runtime' : 'on' }}</code> or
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
            <pre class="hs-fold-code hs-fold-code-dark"><code v-html="foldHighlightedDark" /></pre>
            <div
              ref="foldContainerEl"
              class="hs-bento-canvas hs-canvas-grid hs-fold-canvas mermaid-diagram"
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
        <h2 class="hs-h2">Native in Terminals, CI &amp; AI Agents</h2>
        <p class="hs-sub">
          Built-in <code>mermaid render</code> CLI outputs deterministic SVG or character-cell
          diagrams with no headless browser.
        </p>
      </div>

      <div class="hs-terminal">
        <div class="hs-term-bar">
          <div class="hs-term-dots" aria-hidden="true">
            <span class="hs-tdot hs-tdot-r" />
            <span class="hs-tdot hs-tdot-y" />
            <span class="hs-tdot hs-tdot-g" />
          </div>
          <div class="hs-term-tabs" role="tablist">
            <button
              v-for="tab in CLI_TABS"
              :key="tab.id"
              type="button"
              role="tab"
              class="hs-term-tab"
              :class="{ active: activeCliTabId === tab.id }"
              :aria-selected="activeCliTabId === tab.id"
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
  max-width: 1200px;
  margin: 0 auto;
  padding: 36px 24px 48px;
  display: flex;
  flex-direction: column;
  gap: 72px;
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

.hs-h-kicker-div {
  color: var(--vp-c-text-3);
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
  color: var(--vp-c-text-3);
  user-select: none;
}

.hs-h-cmd-ico {
  width: 14px;
  height: 14px;
  color: var(--vp-c-text-3);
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
  display: flex;
  align-items: center;
  justify-content: center;
}

.hs-svg-target :deep(svg) {
  max-width: 100%;
  max-height: 320px;
  height: auto;
}

.hs-ascii-pre {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--vp-c-text-1);
  white-space: pre;
}

/* Pixel-aligned Shiki + transparent textarea live code editor */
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

.hs-le-err-band {
  position: absolute;
  left: 0;
  right: 0;
  height: 21px;
  background: rgba(248, 81, 73, 0.16);
  border-left: 2px solid #f85149;
  pointer-events: none;
  z-index: 0;
}

.hs-le-gutter {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 16px 12px 16px 14px;
  min-width: 40px;
  text-align: right;
  user-select: none;
  flex-shrink: 0;
}

.hs-le-ln {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  line-height: 21px;
  height: 21px;
  color: #484f58;
}

.hs-le-ln.is-err {
  color: #ff7b72;
  font-weight: 700;
}

.hs-le-overlay {
  position: relative;
  z-index: 1;
  flex: 1;
  display: grid;
  min-width: 0;
}

.hs-le-layer {
  grid-area: 1 / 1;
  margin: 0 !important;
  padding: 16px 18px 16px 4px !important;
  border: 0 !important;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
  font-size: 13px !important;
  line-height: 21px !important;
  letter-spacing: 0px !important;
  word-spacing: 0px !important;
  tab-size: 2 !important;
  white-space: pre !important;
  box-sizing: border-box !important;
  width: 100%;
  min-height: 100%;
}

.hs-le-pre {
  pointer-events: none;
  background: transparent !important;
  color: inherit;
  overflow: visible;
}

.hs-le-pre code {
  font: inherit !important;
  background: transparent !important;
  padding: 0 !important;
  color: inherit;
}

.hs-le-ta {
  background: transparent !important;
  color: transparent !important;
  -webkit-text-fill-color: transparent;
  caret-color: #ff3670;
  resize: none;
  outline: none;
  overflow: hidden;
}

.hs-le-ta::selection {
  background: rgba(255, 54, 112, 0.3);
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
  background-color: var(--vp-c-bg-soft);
  background-image:
    radial-gradient(circle at 72% 50%, rgba(255, 54, 112, 0.08), transparent 52%),
    linear-gradient(to right, var(--vp-c-divider) 1px, transparent 1px),
    linear-gradient(to bottom, var(--vp-c-divider) 1px, transparent 1px);
  background-size: 100% 100%, 28px 28px, 28px 28px;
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
  color: #10b981;
}

.hs-e2-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
}

@media (min-width: 900px) {
  .hs-e2-body {
    grid-template-columns: 410px minmax(0, 1fr);
  }
}

.hs-e2-card {
  border-radius: 14px;
  border: 1px solid #30363d;
  background: rgba(13, 17, 23, 0.95);
  backdrop-filter: blur(14px);
  box-shadow: 0 22px 44px -14px rgba(0, 0, 0, 0.55);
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
  color: #8b949e;
}

.hs-e2-card-foot code {
  font-size: 0.71rem;
  color: #c9d1d9;
  background: none;
  padding: 0;
}

.hs-e2-card-foot.is-err {
  background: rgba(248, 81, 73, 0.16);
  color: #ffa198;
}

.hs-e2-canvas {
  position: relative;
  min-height: 368px;
  padding: 24px 28px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--vp-c-bg) 76%, transparent);
  border: 1px solid var(--vp-c-divider);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: auto;
}

/* 2. Architectural Spec Strip */
.hs-s2-ledger {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
}

@media (max-width: 960px) {
  .hs-s2-ledger {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 540px) {
  .hs-s2-ledger {
    grid-template-columns: minmax(0, 1fr);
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

.hs-s2-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.hs-s2-idx {
  font-family: var(--vp-font-family-mono);
  font-size: 0.69rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-3);
}

.hs-s2-up {
  font-size: 0.85rem;
  color: var(--vp-c-text-3);
  transition: color 0.16s ease, transform 0.16s ease;
}

.hs-s2-col:hover .hs-s2-up {
  color: var(--vp-c-brand-1);
  transform: translate(2px, -2px);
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

/* 3. Ecosystem Strip — Architectural 6×2 Hairline Bento Matrix */
.hs-eco-label {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-2);
}

.hs-eco-v2 {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hs-v2-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}

.hs-v2-sub {
  font-size: 0.8rem;
  color: var(--vp-c-text-3);
}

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

@media (max-width: 680px) {
  .hs-v2-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hs-v2-tag {
  font-size: 0.71rem;
  line-height: 1.2;
  color: var(--vp-c-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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

/* 4. "New in the v13 Engine" — 3-Card Interactive Bento */
.hs-section-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 18px;
}

.hs-h2 {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  font-size: 1.65rem;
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

.hs-eyebrow {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vp-c-brand-1);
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
  background-color: var(--vp-c-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: auto;
}

.hs-canvas-grid {
  background-image:
    linear-gradient(to right, color-mix(in srgb, var(--vp-c-divider) 60%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--vp-c-divider) 60%, transparent) 1px, transparent 1px);
  background-size: 24px 24px;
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
  color: var(--vp-c-text-3);
  transition: color 0.2s;
}

.hs-rc-swaps.active {
  color: var(--card-tint, var(--vp-c-brand-1));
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

/* 5. Terminal CLI Section */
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
  margin: 0;
  padding: 10px 0 2px;
  border-top: 1px dashed #21262d;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8rem;
  line-height: 1.35;
  color: #e6edf3;
  overflow-x: auto;
  white-space: pre;
}
</style>
