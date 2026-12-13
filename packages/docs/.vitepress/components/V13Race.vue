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
const selected = ref(props.data.speed.race.find((entry) => entry.id === 'class')?.id ?? '');
const running = ref(false);
const failure = ref('');
const progress = ref<Record<Side, string>>({ v12: '', v13: '' });
const results = ref<Partial<Record<Side, Result>>>({});

// While a race runs, the bars show the time each version has spent rendering so far.
const started = ref<Partial<Record<Side, number>>>({});
const spent = ref<Partial<Record<Side, number>>>({});
const now = ref(0);

const sources = new Map<string, string>();
let observer: IntersectionObserver | undefined;
let frame = 0;

const entry = computed(
  () => props.data.speed.race.find((item) => item.id === selected.value) ?? props.data.speed.race[0]
);

const isLarge = (item: RaceEntry) => item.headline === false;
const labelOf = (item: RaceEntry) => item.label ?? LABELS[item.id] ?? item.id;
const repsOf = (item: RaceEntry) => (isLarge(item) ? TIMED_RENDERS_LARGE : TIMED_RENDERS);

const ratio = computed(() => {
  const { v12, v13 } = results.value;
  return v12 && v13 ? formatRatio(v12.median / v13.median) : undefined;
});

const percent = (share: number) => `${Math.max(0.5, share * 100)}%`;

// The two bars of one diagram share a scale.
const barWidth = (side: Side) => {
  const { v12, v13 } = results.value;
  if (v12 && v13) {
    return percent(results.value[side]!.median / Math.max(v12.median, v13.median));
  }
  if (!running.value) {
    return '0%';
  }
  // Both bars start at the same width. Once v13 is done its bar stands for the time it took,
  // and the v12 bar grows with the time v12 has taken so far. The track is as long as v12 is
  // expected to take, going by the reference measurement, so the bar grows for the whole wait.
  // If v12 takes longer than that, the scale grows instead and the v13 bar shrinks.
  const expected = entry.value.v12Ms / entry.value.v13Ms;
  const fast = spent.value.v13;
  if (fast === undefined) {
    return percent(1 / expected);
  }
  const slowStart = started.value.v12;
  const slow = Math.max(fast, slowStart === undefined ? 0 : now.value - slowStart);
  const scale = Math.max(fast * expected, slow);
  return percent((side === 'v13' ? fast : slow) / scale);
};

const tick = () => {
  now.value = performance.now();
  frame = requestAnimationFrame(tick);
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
  started.value = {};
  spent.value = {};
  now.value = performance.now();
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    frame = requestAnimationFrame(tick);
  }
  try {
    const source = await loadSource(item);
    const reps = repsOf(item);
    for (const side of ORDER) {
      progress.value[side] = 'Loading…';
      const reply = await panes.value[side]!.request('race', { source, reps }, (step) => {
        now.value = performance.now();
        // Step 0 is the start of rendering: loading the version is not counted.
        started.value[side] ??= now.value;
        progress.value[side] =
          step.done === 0 ? 'Warming up…' : `Render ${step.done} of ${step.total}`;
      });
      spent.value[side] = performance.now() - (started.value[side] ?? performance.now());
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
    cancelAnimationFrame(frame);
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

onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <section id="speed" ref="root" class="v13-section">
    <div class="race-top">
      <div class="race-intro">
        <h2 class="v13-h2">
          Up to <em>{{ props.data.speed.headline }}× faster</em>
        </h2>
        <p class="v13-lead">
          Our benchmark compares the median of 30 renders in Chromium. Pick a diagram to measure the
          speedup on your device.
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
        </div>
        <p v-if="failure" class="v13-error" role="alert">{{ failure }}</p>
        <p v-if="isLarge(entry)" class="v13-note">
          The large flowchart has 500 nodes and takes {{ props.data.versions.v12 }} several seconds
          for each render. It is not part of the headline figure.
        </p>

        <details class="v13-details">
          <summary>How this is measured</summary>
          <p>
            Both versions load before timing starts. Each renders the diagram once as a warm-up and
            {{ TIMED_RENDERS }} more times ({{ TIMED_RENDERS_LARGE }} for the large flowchart). Only
            the call to <code>mermaid.render()</code> is timed. The figure is the median of
            {{ props.data.versions.v12 }} divided by the median of {{ props.data.versions.v13 }}.
            Hover a bar for the fastest and slowest render.
          </p>
          <p>
            On {{ props.data.speed.measuredOn }}, Chromium recorded a median of
            {{ formatMs(entry.v12Ms) }} ms for v12 and {{ formatMs(entry.v13Ms) }} ms for v13 on
            this diagram. Your results will vary by device and browser.
          </p>
        </details>
      </div>
      <div class="v13-race">
        <div class="race-head">
          <h3>Median render time</h3>
          <button type="button" class="v13-chip v13-chip-action" :disabled="running" @click="run">
            {{ running ? 'Running…' : 'Run again' }}
          </button>
        </div>
        <div class="v13-race-bars">
          <div v-for="side in SIDES" :key="side" class="v13-race-row" :title="range(side)">
            <span class="v13-label">{{ side }}</span>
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
            <dt>
              Your device <span>{{ repsOf(entry) }} renders</span>
            </dt>
            <dd aria-live="polite">{{ ratio ? `${ratio}×` : '–' }}</dd>
          </div>
          <div>
            <dt>Chromium <span>30 renders</span></dt>
            <dd>{{ speedup(entry) }}×</dd>
          </div>
        </dl>
      </div>
    </div>

    <div class="v13-grid v13-grid-2">
      <div v-for="side in SIDES" :key="side" class="v13-col">
        <span class="v13-label"
          >{{ labelOf(entry) }} · Mermaid {{ props.data.versions[side] }}</span
        >
        <V13Pane
          :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
          :side="side"
          :version="props.data.versions[side]"
          fit
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.race-top {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: 6%;
  align-items: center;
}

.race-intro {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.v13-race {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding: 20px 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  gap: 20px;
}

.race-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.race-head h3 {
  font-weight: 620;
  color: var(--v13-ink);
}

.v13-grid {
  --v13-fit-height: clamp(200px, 24vw, 300px);
}

.v13-race-bars {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.v13-race-row {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) 7.5rem;
  gap: 12px;
  align-items: center;
}

.v13-race-track {
  display: block;
  height: 10px;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
  overflow: hidden;
}

.v13-race-bar {
  display: block;
  height: 100%;
  min-width: 3px;
  border-radius: 4px;
  transition: width 0.25s linear;
}

.v13-race-bar-v12 {
  background: var(--vp-c-text-2);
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
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin: 0;
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
}

.v13-race-figures div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
}

.v13-race-figures div + div {
  border-left: 1px solid var(--vp-c-divider);
  padding-left: 20px;
}

.v13-race-figures dt {
  display: flex;
  flex-direction: column;
  font-size: 0.875rem;
  font-weight: 600;
}

.v13-race-figures dt span {
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
  font-weight: 400;
}

.v13-race-figures div:first-child dd {
  color: var(--v13-accent);
}

.v13-race-figures dd {
  margin: 0;
  font-size: 1.75rem;
  line-height: 1.3;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}

@media (max-width: 799px) {
  .race-top {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }
  .v13-race {
    padding: 16px;
  }

  .v13-race-figures {
    gap: 6px;
    padding-top: 12px;
  }
}

@media (max-width: 519px), (min-width: 800px) and (max-width: 1040px) {
  .v13-race-figures div {
    flex-direction: column;
    align-items: flex-start;
  }
  .v13-race-row {
    grid-template-columns: 1fr auto;
    gap: 6px;
  }

  .v13-race-track {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .v13-race-bar {
    transition: none;
  }
}
</style>
