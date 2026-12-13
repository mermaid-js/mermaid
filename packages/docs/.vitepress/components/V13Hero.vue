<script setup lang="ts">
import { useData } from 'vitepress';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Side, SiteData } from '../v13Demo.js';
import V13Pane from './V13Pane.vue';
import V13Source from './V13Source.vue';

/** The comparison both tabs share: one diagram source, rendered by both versions. */

const props = defineProps<{ data: SiteData }>();

const SIDES: Side[] = ['v12', 'v13'];

const SAMPLES: { label: string; source: string }[] = [
  {
    label: 'Mindmap',
    source: `mindmap
  root((Release))
    Design
      Sketch
      Review
    Build
      Code
      Test
    Ship
      Publish
      Monitor`,
  },
  {
    label: 'Architecture',
    source: `architecture-beta
    group api(cloud)[API]

    service db(database)[Database] in api
    service disk1(disk)[Storage] in api
    service disk2(disk)[Storage] in api
    service server(server)[Server] in api

    db:L -- R:server
    disk1:T -- B:server
    disk2:T -- B:db
`,
  },
  {
    label: 'Flowchart',
    source: `flowchart LR
    A[Browser] --> B{Cached?}
    B -- yes --> C[Serve]
    B -- no --> D[(Database)]
    D --> C
`,
  },
  {
    label: 'Sequence',
    source: `sequenceDiagram
    participant Shop
    participant Bank
    Shop->>Bank: Charge 20 EUR
    Bank-->>Shop: Approved
    Shop->>Shop: Send receipt
`,
  },
  {
    label: 'Class',
    source: `classDiagram
    class Order {
        +String number
        +total() Money
    }
    class Line {
        +int quantity
    }
    Order "1" *-- "many" Line
`,
  },
  {
    label: 'State',
    source: `stateDiagram-v2
    [*] --> Draft
    Draft --> Review : submit
    Review --> Draft : reject
    Review --> Published : approve
    Published --> [*]
`,
  },
];

const { isDark } = useData();

const selected = ref(SAMPLES[0]);
const source = ref(selected.value.source);

const select = (sample: (typeof SAMPLES)[number]) => {
  selected.value = sample;
  source.value = sample.source;
};
// Whether each version rejected the current text. v13's own error shows in its pane.
const failed = ref<Record<Side, boolean>>({ v12: false, v13: false });
const panes = ref<Partial<Record<Side, InstanceType<typeof V13Pane>>>>({});
const stacked = ref(false);

let debounce: ReturnType<typeof setTimeout> | undefined;

const render = () => {
  for (const side of SIDES) {
    // A failed render shows its error, unedited, inside the pane.
    panes.value[side]?.request('render', { source: source.value }).then(
      () => {
        failed.value[side] = false;
      },
      () => {
        failed.value[side] = true;
      }
    );
  }
};

watch(source, () => {
  clearTimeout(debounce);
  debounce = setTimeout(render, 300);
});

// The docs theme flips its CSS variables on the same tick; read them after it has.
watch(isDark, () => requestAnimationFrame(render));

onMounted(render);

onBeforeUnmount(() => clearTimeout(debounce));
</script>

<template>
  <section id="your-diagram" class="v13-section v13-hero" aria-label="Live comparison">
    <div class="compare-head">
      <div>
        <h2 class="v13-h2">Compare v12 and v13</h2>
        <p class="v13-lead">Edit the source to update both diagrams.</p>
      </div>
      <div class="v13-chips" role="group" aria-label="Sample">
        <button
          v-for="sample in SAMPLES"
          :key="sample.label"
          type="button"
          class="v13-chip"
          :class="{ 'v13-chip-on': sample.source === source }"
          :aria-pressed="sample.source === source"
          @click="select(sample)"
        >
          {{ sample.label }}
        </button>
      </div>
    </div>

    <div class="v13-grid v13-grid-hero" :class="{ 'v13-stacked': stacked }">
      <div class="editor">
        <div class="compare-label">
          <label for="v13-hero-source">
            <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <path d="m6 6-4 4 4 4m8-8 4 4-4 4M12 3 8 17" />
            </svg>
            Source
          </label>
          <button
            type="button"
            :disabled="source === selected.source"
            @click="source = selected.source"
          >
            <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 3v5h5M3 8a7 7 0 1 1 .5 5" />
            </svg>
            Reset
          </button>
        </div>
        <V13Source id="v13-hero-source" v-model="source" :rows="5" label="" numbered />
      </div>

      <div v-for="side in SIDES" :key="side" class="v13-col">
        <div class="compare-label">
          <strong :class="{ current: side === 'v13' }">Mermaid {{ side }}</strong>
          <span>{{ props.data.versions[side] }}</span>
        </div>
        <V13Pane
          :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
          :side="side"
          :version="props.data.versions[side]"
          fit
        />
      </div>
    </div>

    <div class="v13-hero-foot">
      <p class="v13-note">
        <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="8" width="12" height="10" rx="2" />
          <path d="M6 8V6a4 4 0 0 1 8 0v2M10 12v2" />
        </svg>
        Your code stays in your browser.
      </p>
      <button type="button" class="v13-stack" :aria-pressed="stacked" @click="stacked = !stacked">
        {{ stacked ? 'Side by side' : 'Stack views' }}
      </button>
    </div>
    <p v-if="failed.v13 && !failed.v12" class="v13-note" role="status">
      Does this diagram only work in v12? <a :href="props.data.links.bugForm">Report an issue.</a>
    </p>
  </section>
</template>

<style scoped>
.compare-head,
.compare-label,
.v13-hero-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.compare-head {
  flex-wrap: wrap;
}
.compare-head .v13-lead {
  margin: 8px 0 0;
}

.v13-grid-hero {
  --v13-fit-height: 298px;
  grid-template-columns: minmax(0, 1.08fr) repeat(2, minmax(0, 1fr));
  gap: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 6px 24px #10102008;
}

.v13-grid-hero .v13-col {
  gap: 0;
}

.v13-col + .v13-col {
  border-left: 1px solid var(--vp-c-divider);
}

.compare-label {
  height: 46px;
  padding: 0 18px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--v13-surface);
  font-size: 0.875rem;
}

.compare-label strong {
  font-weight: 620;
  color: var(--v13-ink);
}
.compare-label .current {
  color: var(--v13-accent);
}
.compare-label span {
  color: var(--vp-c-text-2);
  font: 0.75rem var(--vp-font-family-mono);
}

.editor {
  background: #1c1d26;
  min-width: 0;
  display: flex;
  flex-direction: column;
  color: #f1eff9;
}

.editor .compare-label {
  background: #242530;
  border-color: #ffffff18;
}
.editor label,
.editor button,
.v13-note {
  display: flex;
  align-items: center;
  gap: 7px;
}
.editor button {
  font-size: 0.78rem;
  color: #fff;
}
.editor button:disabled {
  color: #aaabba;
  cursor: default;
}
.editor button:hover:enabled {
  color: #ff83af;
}

.v13-hero svg {
  stroke: currentColor;
  stroke-width: 1.65;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}

.editor :deep(.v13-source-field) {
  flex: 1;
}
.editor :deep(.v13-source-box),
.v13-col :deep(.v13-frame) {
  border-radius: 0;
  border: 0;
  background-color: transparent;
}

.editor :deep(.v13-source-box:focus-within) {
  outline-offset: -2px;
}
.editor :deep(.v13-source-area) {
  color: #f1eff9;
  resize: none;
}

.v13-hero-foot {
  margin-top: -10px;
}
.v13-stack {
  display: none;
  font-size: 0.8125rem;
  color: var(--v13-accent);
  font-weight: 550;
}

@media (max-width: 959px) {
  .v13-grid-hero {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    --v13-fit-height: clamp(160px, 48vw, 280px);
  }

  .editor {
    grid-column: 1 / -1;
  }
}

@media (max-width: 699px) {
  .v13-hero .v13-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
  }
  .compare-head .v13-lead {
    font-size: 0.875rem;
  }
  .v13-hero .v13-chip {
    flex-shrink: 0;
  }
  .v13-hero .v13-chip:focus-visible {
    outline-offset: -2px;
  }
  .compare-label {
    padding: 0 12px;
    height: 38px;
    font-size: 0.8125rem;
  }
  .compare-label span {
    display: none;
  }
  .v13-stack {
    display: block;
    min-height: 36px;
    white-space: nowrap;
  }
  .v13-stacked {
    grid-template-columns: minmax(0, 1fr);
    --v13-fit-height: 300px;
  }
  .v13-stacked .compare-label span {
    display: inline;
  }
  .v13-stacked .v13-col + .v13-col {
    border-left: 0;
    border-top: 1px solid var(--vp-c-divider);
  }
  .v13-hero-foot .v13-note {
    font-size: 0.75rem;
    line-height: 1.45;
  }
}
</style>
