<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Side, SiteData } from '../v13Demo.js';
import V13Pane from './V13Pane.vue';
import V13Source from './V13Source.vue';

/** The hero both tabs share: one diagram source, rendered by both versions. */

const props = defineProps<{ data: SiteData }>();

const SIDES: Side[] = ['v12', 'v13'];

const SAMPLES: { label: string; source: string }[] = [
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

const source = ref(SAMPLES[0].source);
// Whether each version rejected the current text. v13's own error shows in its pane.
const failed = ref<Record<Side, boolean>>({ v12: false, v13: false });
const panes = ref<Partial<Record<Side, InstanceType<typeof V13Pane>>>>({});
const heights = ref<Record<Side, number>>({ v12: 0, v13: 0 });

let debounce: ReturnType<typeof setTimeout> | undefined;

// Both panes share one height, so the two renders line up.
const height = computed(() => Math.max(heights.value.v12, heights.value.v13));

const render = () => {
  for (const side of SIDES) {
    // A failed render shows its error, unedited, inside the pane.
    panes.value[side]?.request('render', { source: source.value }).then(
      () => {
        failed.value[side] = false;
      },
      () => {
        failed.value[side] = true;
        heights.value[side] = 0;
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
  <section class="v13-hero">
    <h1 class="v13-hero-title">
      {{ props.data.released ? 'Mermaid v13 is here.' : 'Mermaid v13 is in beta.' }}
    </h1>
    <p class="v13-hero-sub">Same diagram text. A new engine underneath.</p>

    <div class="v13-chips" role="group" aria-label="Sample">
      <button
        v-for="sample in SAMPLES"
        :key="sample.label"
        type="button"
        class="v13-chip"
        :class="{ 'v13-chip-on': sample.source === source }"
        :aria-pressed="sample.source === source"
        @click="source = sample.source"
      >
        {{ sample.label }}
      </button>
    </div>

    <div class="v13-grid v13-grid-hero">
      <V13Source id="v13-hero-source" v-model="source" class="v13-hero-source">
        <p class="v13-note">Rendered in your browser. Nothing is uploaded.</p>
      </V13Source>

      <div v-for="side in SIDES" :key="side" class="v13-col">
        <span class="v13-label">{{ props.data.versions[side] }}</span>
        <V13Pane
          :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
          :side="side"
          :version="props.data.versions[side]"
          :height="height"
          :min-height="240"
          @height="(value) => (heights[side] = value)"
        />
      </div>
    </div>

    <p v-if="failed.v13 && !failed.v12" class="v13-note" role="status">
      This works in v12 and not in v13? <a :href="props.data.links.bugForm">Tell us here.</a>
    </p>
  </section>
</template>

<style scoped>
.v13-hero {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.v13-hero-title {
  font-size: 2rem;
  line-height: 1.2;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.v13-hero-sub {
  font-size: 1.125rem;
  color: var(--vp-c-text-2);
}

@media (min-width: 700px) {
  .v13-grid-hero {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .v13-hero-source {
    grid-column: 1 / -1;
  }
}

@media (min-width: 1100px) {
  .v13-grid-hero {
    grid-template-columns: minmax(0, 4fr) minmax(0, 5fr) minmax(0, 5fr);
  }

  .v13-hero-source {
    grid-column: auto;
  }
}
</style>
