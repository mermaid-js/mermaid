<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatBytes, pageBytes, type SiteData } from '../v13Demo.js';

/**
 * I2, the size calculator. Every figure comes from the data file: nothing is bundled or
 * measured in the browser. Diagram types share files, so a combination is the union of the
 * files its types need, not the sum of their sizes.
 */

const props = defineProps<{ data: SiteData }>();

const DIAGRAM_LABELS: Record<string, string> = {
  flowchart: 'Flowchart',
  sequence: 'Sequence',
  class: 'Class',
  state: 'State',
  er: 'Entity relationship',
  gantt: 'Gantt',
  pie: 'Pie',
  mindmap: 'Mindmap',
  timeline: 'Timeline',
  gitgraph: 'Git graph',
  architecture: 'Architecture',
  json: 'JSON',
};

const PLUGIN_LABELS: Record<string, string> = {
  'html-labels': 'HTML labels',
  icons: 'Icons',
  math: 'Math',
  'hand-drawn': 'Hand-drawn look',
  interactions: 'Interactions',
  'layout-elk': 'ELK layout',
};

const size = computed(() => props.data.size);
const diagramIds = computed(() => Object.keys(size.value.v13.diagrams));
const pluginIds = computed(() => Object.keys(size.value.plugins));

const diagrams = ref<string[]>(['flowchart', 'sequence']);
const plugins = ref<string[]>([]);

const pluginsUpFront = computed(() =>
  plugins.value.reduce((total, id) => total + size.value.plugins[id].upFront, 0)
);

const v13Bytes = computed(() => pageBytes(size.value.v13, diagrams.value) + pluginsUpFront.value);
const v12Bytes = computed(() => pageBytes(size.value.v12, diagrams.value));

// Types ticked that 12.4.1 does not have, so its figure leaves them out.
const missingInV12 = computed(() =>
  diagrams.value.filter((id) => !(id in size.value.v12.diagrams)).map((id) => DIAGRAM_LABELS[id])
);

// Math and ELK load most of their code the first time a diagram needs them.
const onUse = computed(() =>
  plugins.value
    .filter((id) => size.value.plugins[id].onUse > 0)
    .map((id) => ({ label: PLUGIN_LABELS[id] ?? id, bytes: size.value.plugins[id].onUse }))
);
</script>

<template>
  <section id="size" class="v13-section">
    <h2 class="v13-h2">Ship only what you use</h2>
    <p class="v13-lead">
      v13 is a small core plus one package per diagram type and optional plugins. Tick what your
      product needs and see what loads.
    </p>

    <div class="v13-grid v13-grid-3">
      <fieldset class="v13-size-group">
        <legend class="v13-label">Diagram types</legend>
        <label v-for="id in diagramIds" :key="id" class="v13-size-option">
          <input v-model="diagrams" type="checkbox" :value="id" />
          <span>{{ DIAGRAM_LABELS[id] ?? id }}</span>
        </label>
      </fieldset>

      <fieldset class="v13-size-group">
        <legend class="v13-label">Plugins</legend>
        <label v-for="id in pluginIds" :key="id" class="v13-size-option">
          <input v-model="plugins" type="checkbox" :value="id" />
          <span>{{ PLUGIN_LABELS[id] ?? id }}</span>
        </label>
        <p class="v13-note">
          A plugin takes effect only when it is registered in code. There is no automatic discovery.
        </p>
        <p v-if="plugins.includes('html-labels')" class="v13-note">
          HTML labels are off by default. Labels are SVG text, so label content cannot inject markup
          into your page.
        </p>
      </fieldset>

      <div class="v13-col">
        <span class="v13-label">Loaded, gzip</span>
        <dl class="v13-size-result" aria-live="polite">
          <div>
            <dt>{{ props.data.versions.v13 }}</dt>
            <dd>{{ formatBytes(v13Bytes) }}</dd>
          </div>
          <div>
            <dt>{{ props.data.versions.v12 }}, same page</dt>
            <dd>{{ formatBytes(v12Bytes) }}</dd>
          </div>
        </dl>
        <p v-for="item in onUse" :key="item.label" class="v13-note">
          {{ item.label }}: {{ formatBytes(item.bytes) }} more, loaded the first time a diagram
          needs it.
        </p>
        <p v-if="missingInV12.length" class="v13-note">
          {{ props.data.versions.v12 }} has no {{ missingInV12.join(' or ') }} diagram, so its
          figure leaves that out.
        </p>
        <p v-if="plugins.length" class="v13-note">
          Plugins are not added to the {{ props.data.versions.v12 }} figure.
        </p>
        <details class="v13-details">
          <summary>How this is measured</summary>
          <p>
            Diagram types: {{ size.method }}. Both versions were loaded from their CDN build,
            <code>dist/mermaid.esm.min.mjs</code>, and the files each diagram type fetched were
            recorded. Types share files, so a shared file is counted once.
          </p>
          <p>Plugins: {{ size.pluginMethod }}.</p>
          <p>Measured on {{ size.measuredOn }}.</p>
        </details>
      </div>
    </div>
  </section>
</template>

<style scoped>
.v13-size-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
}

.v13-size-group legend {
  padding: 0 6px;
}

.v13-size-option {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9375rem;
  color: var(--vp-c-text-1);
  cursor: pointer;
}

.v13-size-option input {
  width: 16px;
  height: 16px;
  accent-color: var(--vp-c-brand-1);
}

.v13-size-result {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}

.v13-size-result dt {
  font-size: 0.8125rem;
  color: var(--vp-c-text-2);
}

.v13-size-result dd {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.3;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}
</style>
