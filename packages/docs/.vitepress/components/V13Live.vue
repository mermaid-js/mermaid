<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Side, SiteData } from '../v13Demo.js';
import V13Copy from './V13Copy.vue';
import V13Pane from './V13Pane.vue';
import V13Source from './V13Source.vue';

/**
 * A live panel: optional sample chips, an optional editable source, one pane per version asked
 * for, and optionally v13's text output of the same source.
 */

export interface LiveSample {
  label: string;
  source: string;
}

const props = withDefaults(
  defineProps<{
    data: SiteData;
    /** Unique on the page: the id of the source field is built from it. */
    id: string;
    samples: LiveSample[];
    sides?: Side[];
    editable?: boolean;
    /** Also show v13's text output, with a copy button. */
    text?: boolean;
  }>(),
  { sides: () => ['v13'], editable: true, text: false }
);

const { isDark } = useData();

const selected = ref(0);
const source = ref(props.samples[0]?.source ?? '');
const panes = ref<Partial<Record<Side, InstanceType<typeof V13Pane>>>>({});
const heights = ref<Record<Side, number>>({ v12: 0, v13: 0 });
const textOutput = ref('');
const textError = ref('');

let debounce: ReturnType<typeof setTimeout> | undefined;
let run = 0;

const height = computed(() => Math.max(...props.sides.map((side) => heights.value[side])));
const columns = computed(
  () => (props.editable ? 1 : 0) + props.sides.length + (props.text ? 1 : 0)
);

const render = () => {
  const mine = ++run;
  for (const side of props.sides) {
    // A failed render shows its error inside the pane.
    panes.value[side]?.request('render', { source: source.value }).catch(() => {
      heights.value[side] = 0;
    });
  }
  if (props.text) {
    panes.value.v13?.request('render', { source: source.value, format: 'ascii' }).then(
      (reply) => {
        if (mine === run) {
          textOutput.value = reply.text ?? '';
          textError.value = '';
        }
      },
      (error: { message: string }) => {
        if (mine === run) {
          textOutput.value = '';
          textError.value = error.message;
        }
      }
    );
  }
};

const select = (index: number) => {
  selected.value = index;
  source.value = props.samples[index].source;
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
  <div class="v13-live">
    <div v-if="props.samples.length > 1" class="v13-chips" role="group" aria-label="Sample">
      <button
        v-for="(sample, index) in props.samples"
        :key="sample.label"
        type="button"
        class="v13-chip"
        :class="{ 'v13-chip-on': index === selected }"
        :aria-pressed="index === selected"
        @click="select(index)"
      >
        {{ sample.label }}
      </button>
    </div>

    <div class="v13-grid" :class="`v13-grid-${columns}`">
      <V13Source v-if="props.editable" :id="`${props.id}-source`" v-model="source" numbered />

      <div v-for="side in props.sides" :key="side" class="v13-col">
        <span class="v13-label">Mermaid {{ props.data.versions[side] }}</span>
        <V13Pane
          :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
          :side="side"
          :version="props.data.versions[side]"
          :height="height"
          @height="(value) => (heights[side] = value)"
        />
      </div>

      <div v-if="props.text" class="v13-col">
        <span class="v13-live-text-head">
          <span class="v13-label">ASCII output</span>
          <V13Copy :text="textOutput" label="Copy ASCII output" />
        </span>
        <p v-if="textError" class="v13-output v13-live-text-error">{{ textError }}</p>
        <pre v-else class="v13-output v13-live-text">{{ textOutput }}</pre>
      </div>
    </div>
  </div>
</template>

<style scoped>
.v13-live {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.v13-live-text-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.v13-live :deep(.v13-source-box) {
  background: #1c1d26;
  border-radius: 12px;
  border-color: transparent;
}

.v13-live :deep(.v13-source-area) {
  color: #f1eff9;
}

.v13-live-text {
  flex: 1;
  line-height: 1.2;
}

.v13-live-text-error {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
