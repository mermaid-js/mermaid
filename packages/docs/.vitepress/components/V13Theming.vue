<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import type { SiteData } from '../v13Demo.js';
import V13Pane from './V13Pane.vue';

/**
 * I4: three colours, changed live. 12.4.1 has to render again for every change; v13 renders
 * once, and the page then sets `--mermaid-*` CSS variables on the diagram.
 */

const props = defineProps<{ data: SiteData }>();

interface Colours {
  fill: string;
  border: string;
  lines: string;
  background: string;
}

const SOURCE = `flowchart LR
    A[Browser] --> B[API]
    B --> C[(Database)]
    B --> D[Cache]
`;

const PRESETS: Record<'Light' | 'Dark', Colours> = {
  Light: { fill: '#eef2ff', border: '#4f46e5', lines: '#4f46e5', background: '#ffffff' },
  Dark: { fill: '#1e293b', border: '#7dd3fc', lines: '#7dd3fc', background: '#0f172a' },
};

const PICKERS: { key: 'fill' | 'border' | 'lines'; label: string }[] = [
  { key: 'fill', label: 'Node fill' },
  { key: 'border', label: 'Node border' },
  { key: 'lines', label: 'Lines' },
];

const colours = ref<Colours>({ ...PRESETS.Light });
const v12 = ref<InstanceType<typeof V13Pane>>();
const v13 = ref<InstanceType<typeof V13Pane>>();
const renders = ref({ v12: 0, v13: 0 });

let v12Busy = false;
let v12Stale = false;
let v13First: ReturnType<InstanceType<typeof V13Pane>['request']> | undefined;

const isDarkColour = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
};

const cssVariables = () => ({
  '--mermaid-mainBkg': colours.value.fill,
  '--mermaid-nodeBorder': colours.value.border,
  '--mermaid-lineColor': colours.value.lines,
});

// 12.4.1: a full render for every change. While one runs, only the newest colours wait.
const renderV12 = async () => {
  if (v12Busy) {
    v12Stale = true;
    return;
  }
  v12Busy = true;
  do {
    v12Stale = false;
    const { fill, border, lines, background } = colours.value;
    try {
      const reply = await v12.value!.request('render', {
        source: SOURCE,
        background,
        config: {
          theme: 'base',
          themeVariables: {
            darkMode: isDarkColour(fill),
            background,
            primaryColor: fill,
            mainBkg: fill,
            primaryBorderColor: border,
            nodeBorder: border,
            lineColor: lines,
          },
        },
      });
      renders.value.v12 = reply.renders ?? renders.value.v12;
    } catch {
      // The pane shows the error.
    }
  } while (v12Stale);
  v12Busy = false;
};

// v13: one render, then CSS variables only.
const updateV13 = async () => {
  try {
    if (!v13First) {
      v13First = v13.value!.request('render', {
        source: SOURCE,
        background: colours.value.background,
        vars: cssVariables(),
        config: { theme: 'base' },
      });
      const reply = await v13First.catch((error: unknown) => {
        v13First = undefined;
        throw error;
      });
      renders.value.v13 = reply.renders ?? renders.value.v13;
      return;
    }
    await v13First;
    // Read the colours after the wait: they may have changed while the first render ran.
    const reply = await v13.value!.request('vars', {
      vars: cssVariables(),
      background: colours.value.background,
    });
    renders.value.v13 = reply.renders ?? renders.value.v13;
  } catch {
    // The pane shows the error.
  }
};

const update = () => {
  void renderV12();
  void updateV13();
};

watch(colours, update, { deep: true });

onMounted(update);
</script>

<template>
  <section id="theming" class="v13-section">
    <h2 class="v13-h2">Change colors without re-rendering</h2>
    <p class="v13-lead">
      Pick a color or try a preset. Watch the render counts as v13 updates the diagram with CSS
      variables.
    </p>

    <div class="v13-grid v13-grid-3">
      <div class="v13-col">
        <span class="v13-label">Controls</span>
        <div class="v13-theming-controls">
          <label v-for="picker in PICKERS" :key="picker.key" class="v13-theming-picker">
            <input v-model="colours[picker.key]" type="color" />
            <span>{{ picker.label }}</span>
            <code>{{ colours[picker.key] }}</code>
          </label>
          <div class="v13-chips">
            <button
              v-for="(preset, name) in PRESETS"
              :key="name"
              type="button"
              class="v13-chip"
              :aria-pressed="colours.background === preset.background"
              :class="{ 'v13-chip-on': colours.background === preset.background }"
              @click="colours = { ...preset }"
            >
              {{ name }}
            </button>
          </div>
        </div>
      </div>

      <div class="v13-col">
        <span class="v13-label">Mermaid {{ props.data.versions.v12 }}</span>
        <V13Pane ref="v12" side="v12" :version="props.data.versions.v12" fit />
        <p class="v13-note" aria-live="polite">
          <strong>{{ renders.v12 }}</strong> {{ renders.v12 === 1 ? 'render' : 'renders' }} ·
          Redraws on each change
        </p>
      </div>

      <div class="v13-col">
        <span class="v13-label">Mermaid {{ props.data.versions.v13 }}</span>
        <V13Pane ref="v13" side="v13" :version="props.data.versions.v13" fit />
        <p class="v13-note" aria-live="polite">
          <strong>{{ renders.v13 }}</strong> render · Updates CSS variables
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.v13-grid {
  --v13-fit-height: 202px;
}
.v13-theming-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}

.v13-theming-picker {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.875rem;
  color: var(--vp-c-text-1);
}

.v13-theming-picker code {
  margin-left: auto;
}
.v13-note strong {
  font-size: 1rem;
  color: var(--v13-ink);
}
.v13-chips button {
  flex: 1;
}

.v13-theming-picker input {
  width: 44px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: none;
  cursor: pointer;
}
</style>
