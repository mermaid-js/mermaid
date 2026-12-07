<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { withSiteBase } from '../theme/siteBase.js';
import {
  formatMs,
  formatRatio,
  median,
  speedup,
  type RaceEntry,
  type Side,
  type SiteData,
} from '../v13Demo.js';
import V13Pane from './V13Pane.vue';

/**
 * I1, the race: each diagram is rendered by both versions on the visitor's device and shown
 * beside the reference measurement from the data file. The two are never the same measurement,
 * so each is labelled with its own method.
 */

const props = defineProps<{ data: SiteData }>();

interface Result {
  median: number;
  min: number;
  max: number;
}

// The fast side first, so a result shows at once.
const ORDER: Side[] = ['v13', 'v12'];
const SIDES: Side[] = ['v12', 'v13'];
const TIMED_RENDERS = 10;
// 12.4.1 needs several seconds for each render of the large diagram.
const TIMED_RENDERS_LARGE = 3;

const LABELS: Record<string, string> = {
  class: 'Class',
  state: 'State',
  mindmap: 'Mindmap',
  flowchart: 'Flowchart',
  sequence: 'Sequence',
};

const root = ref<HTMLElement>();
const panes = ref<Partial<Record<Side, InstanceType<typeof V13Pane>>>>({});
const heights = ref<Record<Side, number>>({ v12: 0, v13: 0 });
const selected = ref(props.data.speed.race.find((entry) => entry.id === 'class')?.id ?? '');
const running = ref(false);
const failure = ref('');
const progress = ref<Record<Side, string>>({ v12: '', v13: '' });
const results = ref<Partial<Record<Side, Result>>>({});

const sources = new Map<string, string>();
let observer: IntersectionObserver | undefined;

const entry = computed(
  () => props.data.speed.race.find((item) => item.id === selected.value) ?? props.data.speed.race[0]
);

const isLarge = (item: RaceEntry) => item.headline === false;
const labelOf = (item: RaceEntry) => item.label ?? LABELS[item.id] ?? item.id;
const repsOf = (item: RaceEntry) => (isLarge(item) ? TIMED_RENDERS_LARGE : TIMED_RENDERS);

const height = computed(() => Math.max(heights.value.v12, heights.value.v13));

const ratio = computed(() => {
  const { v12, v13 } = results.value;
  return v12 && v13 ? formatRatio(v12.median / v13.median) : undefined;
});

// The two bars of one diagram share a scale.
const barWidth = (side: Side) => {
  const { v12, v13 } = results.value;
  const mine = results.value[side];
  if (!mine) {
    return '0%';
  }
  const longest = Math.max(v12?.median ?? 0, v13?.median ?? 0);
  return `${Math.max(0.5, (mine.median / longest) * 100)}%`;
};

const range = (side: Side) => {
  const result = results.value[side];
  return result
    ? `Fastest ${formatMs(result.min)} ms, slowest ${formatMs(result.max)} ms`
    : undefined;
};

const loadSource = async (item: RaceEntry) => {
  let text = sources.get(item.id);
  if (text === undefined) {
    const response = await fetch(withSiteBase(`/v13-demo/${item.source}`));
    if (!response.ok) {
      throw new Error(`Could not load ${item.source}: HTTP ${response.status}`);
    }
    text = await response.text();
    sources.set(item.id, text);
  }
  return text;
};

const run = async () => {
  if (running.value) {
    return;
  }
  const item = entry.value;
  running.value = true;
  failure.value = '';
  results.value = {};
  progress.value = { v12: '', v13: '' };
  try {
    const source = await loadSource(item);
    const reps = repsOf(item);
    for (const side of ORDER) {
      progress.value[side] = 'Loading…';
      const reply = await panes.value[side]!.request('race', { source, reps }, (step) => {
        progress.value[side] = `Render ${step.done} of ${step.total}`;
      });
      const times = reply.times ?? [];
      results.value[side] = {
        median: median(times),
        min: Math.min(...times),
        max: Math.max(...times),
      };
      progress.value[side] = '';
    }
  } catch (e) {
    failure.value = (e as { message?: string }).message ?? String(e);
    progress.value = { v12: '', v13: '' };
  } finally {
    running.value = false;
  }
};

const select = (item: RaceEntry) => {
  if (running.value) {
    return;
  }
  selected.value = item.id;
  void run();
};

onMounted(() => {
  // The first race starts when the visitor gets here, not on page load.
  if (!root.value || typeof IntersectionObserver === 'undefined') {
    return;
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((item) => item.isIntersecting)) {
        observer?.disconnect();
        void run();
      }
    },
    { threshold: 0.25 }
  );
  observer.observe(root.value);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <section id="speed" ref="root" class="v13-section">
    <h2 class="v13-h2">Up to {{ props.data.speed.headline }}× faster</h2>
    <p class="v13-lead">
      Six diagrams, rendered by both versions on your device. Reference: median of 30 renders in
      Chromium on a quiet machine.
    </p>

    <div class="v13-chips" role="group" aria-label="Diagram">
      <button
        v-for="item in props.data.speed.race"
        :key="item.id"
        type="button"
        class="v13-chip"
        :class="{ 'v13-chip-on': item.id === selected }"
        :aria-pressed="item.id === selected"
        :disabled="running"
        @click="select(item)"
      >
        {{ labelOf(item) }}
      </button>
      <button type="button" class="v13-chip v13-chip-action" :disabled="running" @click="run">
        Run again
      </button>
    </div>

    <div class="v13-race">
      <div class="v13-race-bars">
        <div v-for="side in SIDES" :key="side" class="v13-race-row" :title="range(side)">
          <span class="v13-label">{{ props.data.versions[side] }}</span>
          <span class="v13-race-track">
            <span
              class="v13-race-bar"
              :class="`v13-race-bar-${side}`"
              :style="{ width: barWidth(side) }"
            ></span>
          </span>
          <span class="v13-race-value" aria-live="polite">
            <template v-if="results[side]">{{ formatMs(results[side]!.median) }} ms</template>
            <template v-else>{{ progress[side] || '–' }}</template>
          </span>
        </div>
      </div>

      <dl class="v13-race-figures">
        <div>
          <dt>On this device, {{ repsOf(entry) }} renders</dt>
          <dd aria-live="polite">{{ ratio ? `${ratio}×` : '–' }}</dd>
        </div>
        <div>
          <dt>Reference, 30 renders</dt>
          <dd>{{ speedup(entry) }}×</dd>
        </div>
      </dl>
    </div>

    <p v-if="failure" class="v13-error" role="alert">{{ failure }}</p>
    <p v-if="isLarge(entry)" class="v13-note">
      The large flowchart has 500 nodes and takes {{ props.data.versions.v12 }} several seconds for
      each render. It is not part of the headline figure.
    </p>

    <details class="v13-details">
      <summary>How this is measured</summary>
      <p>
        On this device: both versions load first, which is not timed. Each then renders the diagram
        once as a warm-up and {{ TIMED_RENDERS }} more times ({{ TIMED_RENDERS_LARGE }} for the
        large flowchart). Only the call to <code>mermaid.render()</code> is timed. The figure is the
        median of {{ props.data.versions.v12 }} divided by the median of
        {{ props.data.versions.v13 }}. Hover a bar for the fastest and slowest render.
      </p>
      <p>
        Reference: {{ props.data.speed.method }}. Measured on {{ props.data.speed.measuredOn }} on
        the machine "{{ props.data.speed.machine }}": {{ formatMs(entry.v12Ms) }} ms against
        {{ formatMs(entry.v13Ms) }} ms for this diagram. {{ props.data.versions.v13 }} keeps getting
        faster as it warms up, so 10 renders usually show a smaller gap than 30.
      </p>
    </details>

    <div class="v13-grid v13-grid-2">
      <div v-for="side in SIDES" :key="side" class="v13-col">
        <span class="v13-label">{{ props.data.versions[side] }}</span>
        <V13Pane
          :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
          :side="side"
          :version="props.data.versions[side]"
          :height="height"
          :max-height="360"
          @height="(value) => (heights[side] = value)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.v13-race {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px 32px;
  align-items: center;
}

@media (min-width: 700px) {
  .v13-race {
    grid-template-columns: minmax(0, 1fr) auto;
  }
}

.v13-race-bars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.v13-race-row {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr) 7.5rem;
  gap: 12px;
  align-items: center;
}

.v13-race-track {
  display: block;
  height: 14px;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
  overflow: hidden;
}

.v13-race-bar {
  display: block;
  height: 100%;
  min-width: 3px;
  border-radius: 4px;
  transition: width 0.3s ease;
}

.v13-race-bar-v12 {
  background: var(--vp-c-text-3);
}

.v13-race-bar-v13 {
  background: var(--vp-c-brand-1);
}

.v13-race-value {
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--vp-c-text-1);
}

.v13-race-figures {
  display: flex;
  gap: 32px;
  margin: 0;
}

.v13-race-figures dt {
  font-size: 0.8125rem;
  color: var(--vp-c-text-2);
}

.v13-race-figures dd {
  margin: 0;
  font-size: 1.75rem;
  line-height: 1.3;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}

@media (prefers-reduced-motion: reduce) {
  .v13-race-bar {
    transition: none;
  }
}
</style>
