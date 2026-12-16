<script lang="ts">
import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import tsLang from 'shiki/langs/typescript.mjs';
import githubDark from 'shiki/themes/github-dark.mjs';
import githubLight from 'shiki/themes/github-light.mjs';

const highlighter = createHighlighterCoreSync({
  themes: [githubLight, githubDark],
  langs: [tsLang],
  engine: createJavaScriptRegexEngine(),
});
</script>

<script setup lang="ts">
import { computed, ref, nextTick, onMounted, watch } from 'vue';
import { useData } from 'vitepress';
import { useClipboard, useScroll } from '@vueuse/core';
import MiniSearch from 'minisearch';
import { diagramData } from '@mermaid-js/examples';
import DiagramThumbnail, { popularDiagrams } from '../theme/DiagramThumbnail.vue';
import { data as measuredSizes } from '../bundleSizes.data.js';
import { data as diagrams } from '../diagramOptions.data.js';
import { data as peers } from '../packagePeers.data.js';
import { features, layouts, type DiagramOption } from './setupOptions.js';
import { createSnippet, installCommand } from './setupSnippet.js';

const props = withDefaults(defineProps<{ initialMode?: 'full' | 'base' | 'max' }>(), {
  initialMode: 'full',
});
const { isDark } = useData();
const samples: Record<string, string> = Object.fromEntries(
  diagramData.map((d) => [d.id, d.examples[0]?.code])
);
Object.assign(samples, {
  sequence: 'sequenceDiagram\n    Client->>API: Request\n    API-->>Client: Response',
  gantt: 'gantt\n    dateFormat YYYY-MM-DD\n    Design :a, 2026-01-01, 3d\n    Build :after a, 5d',
  pie: 'pie\n    "Ready" : 72\n    "In progress" : 28',
  state: 'stateDiagram-v2\n    [*] --> Draft\n    Draft --> Published',
  class: 'classDiagram\n    Document <|-- Article\n    Document : +String title',
  agentflow: 'agentflow TB\n  flow review["Review"]\n    work["Read draft"]@{ shape: task }\n  end',
  zenuml: 'zenuml\n    Alice->Bob: Hello',
  info: 'info',
  er: 'erDiagram\n    USER ||--o{ ORDER : places',
  json: 'json\n{ "service": "api", "version": 13 }',
});
const sizeHintOf = (f: (typeof features)[number]) => measuredSizes[f.id]?.sizeHint ?? f.sizeHint;
const tooltipOf = (f: (typeof features)[number]) => {
  const m = measuredSizes[f.id];
  const desc = m?.lazyHint
    ? f.description.replace(/lazy \d+(?:\.\d)? kB[^)]*/, m.lazyHint)
    : f.description;
  return `${desc} · ${sizeHintOf(f)}`;
};
const featureStyle: Record<string, [string, string]> = {
  icons: ['mdi-shape-outline', 'Icon packs for nodes and labels'],
  math: ['mdi-sigma', 'Render mathematical expressions'],
  'hand-drawn': ['mdi-pencil-outline', 'Sketch-style outlines'],
  interactions: ['mdi-cursor-default-click-outline', 'Clicks, hover effects and menus'],
  'html-labels': ['mdi-code-tags', 'Format labels with HTML'],
};

const open = ref(true);
const pm = ref('npm');
const target = ref('Browser');
const tier = ref(
  props.initialMode === 'base' ? 'custom' : props.initialMode === 'max' ? 'max' : 'standard'
);
const chosen = ref(['flowchart']);
const enabled = ref<string[]>([]);
const layout = ref('');
const search = ref('');
const ascii = ref(false);
const show = ref('flowchart');
const cdn = computed(() => pm.value === 'CDN'),
  node = computed(() => target.value === 'Node.js' && !cdn.value);
const base = computed(() => tier.value === 'custom' && !cdn.value),
  max = computed(() => tier.value === 'max' && !cdn.value);
const tiers = [
  { id: 'standard', name: 'Standard', note: 'All diagrams, loaded on demand' },
  { id: 'max', name: 'All-in-one', note: 'All diagrams, plugins and layouts' },
  { id: 'custom', name: 'Custom', note: 'Choose the diagrams you need' },
];
function reset() {
  target.value = 'Browser';
  tier.value = 'standard';
  enabled.value = [];
  chosen.value = ['flowchart'];
  show.value = 'flowchart';
  layout.value = '';
  search.value = '';
  ascii.value = false;
}
function toggle(id: string) {
  enabled.value = enabled.value.includes(id)
    ? enabled.value.filter((k) => k !== id)
    : [...enabled.value, id];
}

const popular = Object.fromEntries(popularDiagrams.map((item) => [item.type, item]));
const finder = ref<HTMLInputElement | null>(null),
  notice = ref('');
const titles: Record<string, string> = {
  flowchart: 'Flowchart',
  er: 'ER diagram',
  pie: 'Pie chart',
};
const titleOf = (d: DiagramOption) => titles[d.id] || d.label;
const extras: Record<string, string> = {
  er: 'entity relationship database erd',
  flowchart: 'swimlane flow chart graph',
  journey: 'customer journey',
  xychart: 'bar line graph',
  ishikawa: 'fishbone cause effect',
  json: 'yaml',
  treeView: 'tree view hierarchy',
  class: 'uml',
  state: 'uml',
  sequence: 'uml',
  usecase: 'uml',
  gantt: 'schedule planning',
  mindmap: 'mind map',
  gitGraph: 'git graph branches',
  c4: 'architecture',
  zenuml: 'sequence',
  packet: 'network',
  requirement: 'requirements',
};
const alphabetic = [...diagrams].sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'en'));
const favorites = Object.keys(popular).map((id) => diagrams.find((d) => d.id === id)!);
const ordered = [...favorites, ...alphabetic.filter((d) => !popular[d.id])];
const diagramSearch = new MiniSearch({
  fields: ['title', 'label', 'id', 'pkg', 'exportName', 'keywords'],
  searchOptions: { prefix: true, fuzzy: 0.15, combineWith: 'AND' },
  tokenize: (text) => text.toLowerCase().split(/[\s/@&-]+/).filter(Boolean),
});
diagramSearch.addAll(
  ordered.map((d) => ({
    ...d,
    title: titleOf(d),
    keywords: extras[d.id] || '',
  }))
);
const matches = computed(() => {
  const term = search.value.trim();
  if (!term) return ordered;
  const matchedIds = new Set(diagramSearch.search(term).map((r) => String(r.id)));
  return ordered.filter((d) => matchedIds.has(d.id));
});
const allPicked = computed(
  () => matches.value.length > 0 && matches.value.every((d) => chosen.value.includes(d.id))
);
// Only Standard and All-in-one load the part that draws swimlane lanes. Custom with Flowchart
// reads a swimlane and draws it without them (`SWIMLANE_LANES_NOT_DRAWN`).
const swimlaneNote =
  'Custom draws a swimlane without its lanes. Use Standard or All-in-one for swimlanes.';
const aboutSwimlanes = computed(() => /swim/i.test(search.value));
function clearSearch() {
  search.value = '';
  finder.value?.focus();
}
function selectVisible() {
  chosen.value = Array.from(new Set([...chosen.value, ...matches.value.map((d) => d.id)]));
  notice.value = '';
}
function pick(d: DiagramOption) {
  notice.value = '';
  if (chosen.value.includes(d.id)) {
    if (chosen.value.length === 1) {
      notice.value = 'Choose another diagram before removing the last one.';
      return;
    }
    chosen.value = chosen.value.filter((id) => id !== d.id);
  } else {
    chosen.value = [...chosen.value, d.id];
    show.value = d.id;
  }
}
function pickFirst() {
  if (matches.value.length === 1 && !chosen.value.includes(matches.value[0].id)) {
    pick(matches.value[0]);
    clearSearch();
  }
}
watch(search, () => (notice.value = ''));
watch(tier, () => {
  if (!base.value) show.value = 'flowchart';
  search.value = '';
  notice.value = '';
});

const available = computed(() =>
  features.filter(
    (f) =>
      f.kind === 'extension' && (!node.value || !['interactions', 'html-labels'].includes(f.id))
  )
);
const addons = computed(() => available.value.filter((f) => enabled.value.includes(f.id)));
const included = (l: { id: string }) => max.value || enabled.value.includes('layout-' + l.id);
const engines = computed(() => layouts.filter(included));
const selected = computed(() =>
  cdn.value
    ? []
    : [
        ...(max.value ? available.value : addons.value),
        ...features.filter(
          (f) => f.kind === 'layout' && (max.value || enabled.value.includes(f.id))
        ),
      ]
);
function toggleEngine(l: { id: string }) {
  if (max.value) return;
  const first = engines.value.length === 0;
  toggle('layout-' + l.id);
  if (first) layout.value = l.id;
}
watch(engines, (list) => {
  if (!cdn.value && !list.some((l) => l.id === layout.value)) layout.value = list[0]?.id || '';
});
const has = (id: string) => selected.value.some((f) => f.id === id);
const withIcons = computed(() => has('icons'));
const current = computed(() => diagrams.filter((d) => chosen.value.includes(d.id)));
const previewChoices = computed(() => (base.value ? current.value : diagrams));
watch(
  previewChoices,
  (opts) => {
    if (!opts.some((d) => d.id === show.value)) show.value = opts[0]?.id || 'flowchart';
  },
  { immediate: true, flush: 'sync' }
);
const supports = computed(() => !!diagrams.find((d) => d.id === show.value)?.supportsAscii);
const asText = computed(() => !cdn.value && ascii.value && supports.value);
const summary = computed(() =>
  max.value
    ? 'All diagrams · Plugins and layouts included'
    : (base.value
        ? chosen.value.length + ' diagram' + (chosen.value.length === 1 ? '' : 's')
        : 'All diagrams · Lazy loaded') +
      ' · ' +
      (selected.value.length
        ? selected.value.length + ' add-on' + (selected.value.length === 1 ? '' : 's')
        : 'No extra plugins')
);
const customized = computed(() => base.value || max.value || selected.value.length);
const embedSource = 'flowchart LR; A[Build] --> B[Test] --> C[Ship]';

const options = computed(() => ({
  max: max.value,
  node: node.value,
  diagrams: base.value ? current.value : [],
  plugins: selected.value,
  ascii: asText.value,
  layout: cdn.value ? '' : layout.value,
}));
const command = computed(() =>
  cdn.value
    ? '<pre class="mermaid">' +
      embedSource.replaceAll('>', '&gt;') +
      '</pre><script src="https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js"><\/script>'
    : installCommand(pm.value, options.value, peers)
);
const commandBox = ref<HTMLElement | null>(null);
const { arrivedState, measure: measureCommandScroll } = useScroll(commandBox);
const moreLeft = computed(() => !arrivedState.left);
const moreRight = computed(() => !arrivedState.right);
watch(
  command,
  () => {
    if (commandBox.value) commandBox.value.scrollLeft = 0;
    measureCommandScroll();
  },
  { flush: 'post' }
);
const source = computed(() => {
  if (cdn.value) return embedSource;
  if (show.value !== 'flowchart') return samples[show.value] || '';
  if (asText.value) return 'flowchart LR\n  A[Build] --> B[Test] --> C[Ship]';
  const a = withIcons.value ? 'fa:fa-rocket Build' : 'Build',
    b = has('math') ? '"$$x^2$$"' : 'Test',
    c = withIcons.value ? 'fa:fa-check Ship' : 'Ship';
  return [
    'flowchart LR',
    '  A[' + a + '] --> B[' + b + '] --> C[' + c + ']',
    '  A --> D[Lint] --> C',
    '  A --> E[Docs]',
  ].join('\n');
});

const code = computed(() => createSnippet(options.value, source.value));
const highlightedCode = computed(() =>
  highlighter
    .codeToHtml(code.value, {
      lang: 'typescript',
      theme: isDark.value ? 'github-dark' : 'github-light',
      structure: 'inline',
    })
    .replaceAll('<br>', '\n')
);
const diagram = ref<HTMLElement | null>(null);
const drawing = ref(''),
  error = ref(''),
  plain = ref('');
const copiedSlot = ref(0);
const {
  copy: copyToClipboard,
  copied: isClipboardCopied,
  isSupported: clipboardSupported,
} = useClipboard({ legacy: true });
const copied = computed(() => (isClipboardCopied.value ? copiedSlot.value : 0));
const failure = ref(false);

onMounted(() => {
  watch(
    [source, options, isDark],
    async ([text, settings, dark], _, onCleanup) => {
      let stale = false;
      onCleanup(() => {
        stale = true;
      });
      error.value = '';
      drawing.value = '';
      plain.value = '';
      try {
        const { renderSetup } = await import('./setupPreview.js');
        if (stale) return;
        const result = await renderSetup(text, settings, dark);
        if (stale) return;
        drawing.value = result.svg;
        plain.value = result.text;
        if (result.bindFunctions) {
          await nextTick();
          if (!stale && diagram.value) result.bindFunctions(diagram.value);
        }
      } catch {
        if (!stale) error.value = 'Preview unavailable for this combination.';
      }
    },
    { immediate: true }
  );
});
async function copy(s: string, id: number) {
  if (!clipboardSupported.value) {
    failure.value = true;
    return;
  }
  copiedSlot.value = id;
  failure.value = false;
  await copyToClipboard(s);
}
</script>
<template>
  <div id="setup">
    <section class="kit">
      <div class="kit-grid">
        <div class="kit-install">
          <div class="topline">
            <div class="tabrow">
              <button
                v-for="m in ['npm', 'pnpm', 'yarn', 'bun', 'CDN']"
                :key="m"
                :aria-pressed="pm === m"
                @click="pm = m"
              >
                {{ m }}
              </button>
            </div>
            <button class="copy-btn" @click="copy(command, 1)" aria-label="Copy install command">
              <i class="mdi" :class="copied === 1 ? 'mdi-check' : 'mdi-content-copy'"></i
              >{{ copied === 1 ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <div
            ref="commandBox"
            class="command"
            :class="{ moreLeft, moreRight }"
            aria-live="polite"
            tabindex="0"
            role="region"
            aria-label="Install command"
          >
            <span v-if="!cdn" class="prompt">$</span>
            <pre>{{ command }}</pre>
          </div>
          <div class="summary">
            <i class="mdi mdi-check-circle-outline"></i
            >{{ cdn ? 'No build step · Paste before the closing body tag' : summary }}
          </div>
        </div>
        <section v-if="!cdn" class="kit-config" :class="{ expanded: open }">
          <button @click="open = !open" class="reveal" :aria-expanded="open">
            <i class="mdi mdi-tune-variant"></i>Customize installation
            <small v-if="customized && !open">{{ summary }}</small>
            <i class="mdi" :class="open ? 'mdi-chevron-up' : 'mdi-chevron-down'"></i>
          </button>
          <div class="choices" v-show="open">
            <div class="field">
              <div class="row">
                <strong>Package</strong><button @click="reset" class="quiet">Reset</button>
              </div>
              <div class="tiers" role="radiogroup" aria-label="Package">
                <label v-for="t in tiers" :key="t.id" :class="{ picked: t.id === tier }">
                  <input type="radio" v-model="tier" :value="t.id" name="package" />
                  <span
                    ><strong>{{ t.name }}</strong
                    ><span>{{ t.note }}</span></span
                  ><i
                    v-if="tier === t.id"
                    class="mdi mdi-check-circle choice-tick"
                    aria-hidden="true"
                  ></i>
                </label>
              </div>
            </div>
            <section class="field dp" v-if="base" aria-label="Diagram picker">
              <div class="row dp-head">
                <strong>Diagrams</strong>
                <div class="dp-search">
                  <i class="mdi mdi-magnify" aria-hidden="true"></i>
                  <input
                    type="search"
                    aria-label="Search all diagrams"
                    ref="finder"
                    v-model="search"
                    placeholder="Search all diagrams"
                    @keydown.esc.prevent="clearSearch"
                    @keydown.enter.prevent="pickFirst"
                  />
                  <button v-if="search" @click="clearSearch" aria-label="Clear diagram search">
                    <i class="mdi mdi-close"></i>
                  </button>
                </div>
                <button
                  class="quiet"
                  @click="selectVisible"
                  :disabled="allPicked || !matches.length"
                >
                  {{ search.trim() ? 'Add matches' : 'Select all' }}
                </button>
              </div>
              <div v-if="matches.length" class="dp-grid" role="group" aria-label="Diagram packages">
                <div
                  class="dp-item"
                  v-for="d in matches"
                  :key="d.id"
                  :class="{ on: chosen.includes(d.id), visual: popular[d.id] && !search.trim() }"
                >
                  <button
                    type="button"
                    class="dp-pick"
                    :aria-pressed="chosen.includes(d.id)"
                    @click="pick(d)"
                    :aria-label="titleOf(d)"
                    :title="titleOf(d) + ' · ' + d.pkg"
                  >
                    <DiagramThumbnail
                      v-if="popular[d.id] && !search.trim()"
                      :id="popular[d.id].id"
                      :style="{ '--accent': popular[d.id].color }"
                      :stroke-width="3.25"
                    />
                    <span>{{ titleOf(d) }}</span>
                    <i
                      aria-hidden="true"
                      class="mdi"
                      :class="chosen.includes(d.id) ? 'mdi-check-circle' : 'mdi-plus'"
                    ></i>
                  </button>
                </div>
              </div>
              <div class="dp-empty" v-else>
                No diagrams found. <button @click="clearSearch">Clear search</button>
              </div>
              <div
                v-if="notice || search.trim() || chosen.includes('flowchart')"
                class="dp-info"
                role="status"
              >
                <span v-if="notice" class="dp-notice">{{ notice }}</span>
                <span v-else-if="aboutSwimlanes">{{ swimlaneNote }}</span>
                <span v-else-if="search.trim()"
                  >{{ matches.length }} {{ matches.length === 1 ? 'match' : 'matches' }} across all
                  diagrams</span
                >
                <span v-else-if="chosen.includes('flowchart')">{{ swimlaneNote }}</span>
              </div>
            </section>
            <div class="field">
              <div class="row">
                <strong>{{ max ? 'Included features' : 'Optional features' }}</strong
                ><span v-if="!max" class="meta">{{ addons.length }} selected</span>
              </div>
              <div
                class="feature-list"
                role="group"
                :aria-label="max ? 'Included features' : 'Optional features'"
              >
                <button
                  type="button"
                  v-for="f in available"
                  :key="f.id"
                  class="feature"
                  :aria-label="f.label"
                  :aria-pressed="max || enabled.includes(f.id)"
                  :disabled="max"
                  @click="toggle(f.id)"
                  :title="tooltipOf(f)"
                >
                  <i
                    :class="['mdi', featureStyle[f.id][0], 'feature-icon']"
                    aria-hidden="true"
                  ></i>
                  <span class="feature-name"
                    >{{ f.id === 'hand-drawn' ? 'Hand-drawn' : f.label }}
                    <span class="feature-caption">{{
                      max && f.id === 'icons' ? 'Font Awesome 6 Solid' : featureStyle[f.id][1]
                    }}</span>
                  </span>
                  <small v-if="!max"
                    >{{ sizeHintOf(f).split(' gz')[0] }}{{ f.id === 'math' ? '*' : '' }}</small
                  >
                  <span v-if="!max" class="toggle-track" aria-hidden="true"></span>
                  <i v-else aria-hidden="true" class="mdi pick-icon mdi-check"></i>
                </button>
              </div>
              <span v-if="!max" class="meta"
                >Estimated gzip sizes · *MathJax loads separately on use</span
              >
            </div>
            <div class="field">
              <div class="row">
                <strong>Additional Layouts</strong
                ><span class="meta">{{ max ? 'All layouts included' : 'Select one or more' }}</span>
              </div>
              <div class="layout-options" role="group" aria-label="Additional layouts to install">
                <button
                  v-for="l in layouts"
                  :key="l.id"
                  type="button"
                  class="engine"
                  :class="{ picked: included(l) }"
                  :aria-label="l.name"
                  :aria-pressed="included(l)"
                  :disabled="max"
                  @click="toggleEngine(l)"
                >
                  <i aria-hidden="true" :class="['mdi', l.icon]"></i>
                  <span>{{ l.name }}</span>
                  <i
                    class="mdi engine-mark"
                    :class="included(l) ? 'mdi-check-circle' : 'mdi-plus'"
                    aria-hidden="true"
                  ></i>
                </button>
              </div>
              <div class="example-choice" v-if="engines.length > 1">
                <span>Example layout</span>
                <div class="switches" role="radiogroup" aria-label="Example layout">
                  <label v-for="l in engines" :key="l.id" :class="{ active: l.id === layout }">
                    <input type="radio" name="example-engine" :value="l.id" v-model="layout" />
                    {{ l.name }}
                  </label>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section class="example">
          <div class="example-head">
            <strong>{{ cdn ? 'Live preview' : 'Quick example' }}</strong>
            <div class="switches" v-if="!cdn">
              <button
                v-for="env in ['Browser', 'Node.js']"
                :key="env"
                :aria-pressed="target === env"
                @click="target = env"
              >
                {{ env }}
              </button>
            </div>
            <div class="preview-options" v-if="!cdn">
              <select v-if="base" v-model="show" aria-label="Preview diagram">
                <option v-for="d in previewChoices" :key="d.id" :value="d.id">
                  {{ titleOf(d) }}
                </option>
              </select>
              <label class="extra">
                ASCII
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="ASCII output"
                  :checked="asText"
                  :disabled="!supports"
                  :aria-describedby="supports ? undefined : 'ascii-unavailable'"
                  @change="ascii = !ascii"
                />
              </label>
            </div>
            <span id="ascii-unavailable" v-if="!cdn && !supports" class="meta"
              >ASCII output is unavailable for this diagram.</span
            >
          </div>
          <div class="result">
            <div class="stage">
              <span v-if="error">{{ error }}</span>
              <pre v-else-if="asText">{{ plain }}</pre>
              <div v-else ref="diagram" class="diagram" v-html="drawing"></div>
            </div>
            <div v-if="!cdn" class="topline">
              <span class="file-label"
                ><i aria-hidden="true" class="mdi mdi-language-typescript"></i>diagram.ts</span
              >
              <button class="copy-btn" @click="copy(code, 2)" aria-label="Copy example code">
                <i class="mdi" :class="copied === 2 ? 'mdi-check' : 'mdi-content-copy'"></i
                >{{ copied === 2 ? 'Copied' : 'Copy code' }}
              </button>
            </div>
            <pre v-if="!cdn" class="source" v-html="highlightedCode"></pre>
          </div>
        </section>
      </div>
      <div class="feedback" role="status" v-if="failure">
        Copy unavailable. Select and copy the text directly.
      </div>
    </section>
  </div>
</template>
<style src="./pluginPicker.css"></style>
