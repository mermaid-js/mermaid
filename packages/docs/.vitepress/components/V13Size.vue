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

const largest = computed(() => Math.max(v12Bytes.value, v13Bytes.value, 1));
const reduction = computed(() => Math.round((1 - v13Bytes.value / v12Bytes.value) * 100));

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
      Pick the diagram types and plugins your product needs to compare compressed download sizes.
    </p>

    <div class="v13-grid v13-size">
      <div class="options">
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
          <p class="v13-note">Register each plugin in your code to enable it.</p>
          <p v-if="plugins.includes('html-labels')" class="v13-note">
            HTML labels are off by default. Labels are SVG text, so label content cannot inject
            markup into your page.
          </p>
        </fieldset>
      </div>
      <div class="v13-col v13-size-summary">
        <span class="v13-label">Download size (gzip)</span>
        <dl class="v13-size-result" aria-live="polite">
          <div>
            <dt>v12</dt>
            <dd>{{ formatBytes(v12Bytes) }}</dd>
            <span aria-hidden="true"
              ><i :style="{ width: (v12Bytes / largest) * 100 + '%' }"
            /></span>
          </div>
          <div>
            <dt>v13</dt>
            <dd>{{ formatBytes(v13Bytes) }}</dd>
            <span aria-hidden="true"
              ><i :style="{ width: (v13Bytes / largest) * 100 + '%' }"
            /></span>
          </div>
        </dl>
        <p v-if="!missingInV12.length && !plugins.length && reduction > 0" class="size-saving">
          <strong>{{ reduction }}%</strong> smaller with v13
        </p>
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
.v13-size {
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  gap: 4%;
  align-items: start;
}

.options {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.v13-size-group {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-content: start;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.v13-size-group legend {
  padding: 0 0 10px;
}

.v13-size-group .v13-note {
  grid-column: 1 / -1;
  margin-top: 6px;
  line-height: 1.55;
}

.v13-size-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  font-size: 0.85rem;
  line-height: 1.4;
  cursor: pointer;
}

.v13-size-option:has(:checked) {
  background: var(--v13-tint);
  border-color: color-mix(in srgb, var(--v13-accent) 45%, transparent);
}

.v13-size-option:hover {
  border-color: var(--v13-accent);
}

.v13-size-option input {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  accent-color: var(--vp-c-brand-1);
}

.v13-size-summary {
  padding: 24px;
  border-radius: 14px;
  background: var(--v13-surface);
  border: 1px solid var(--vp-c-divider);
  overflow-wrap: anywhere;
  gap: 14px;
}

.v13-size-summary .v13-label {
  font-size: 1rem;
  color: var(--v13-ink);
}

.v13-size-result {
  display: grid;
  gap: 20px;
  margin: 6px 0;
}

.v13-size-result div {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 6px;
  font-size: 0.94rem;
  font-weight: 600;
}

.v13-size-result dd {
  margin: 0;
  font-family: var(--vp-font-family-mono);
}

.v13-size-result span {
  grid-column: 1 / -1;
  border-radius: 4px;
  overflow: hidden;
  background: var(--vp-c-divider);
}

.v13-size-result i {
  display: block;
  height: 10px;
  background: var(--vp-c-text-2);
}

.v13-size-result div + div i {
  background: var(--vp-c-brand-1);
}

.size-saving {
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
  font-size: 0.9rem;
}

.size-saving strong {
  color: var(--v13-accent);
  margin-right: 4px;
  font-size: 1.75rem;
  font-weight: 650;
  letter-spacing: -0.04em;
}

@media (max-width: 920px) {
  .v13-size {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
}

@media (max-width: 600px) {
  .v13-size-group {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .v13-size-summary {
    padding: 16px;
  }
}
</style>
