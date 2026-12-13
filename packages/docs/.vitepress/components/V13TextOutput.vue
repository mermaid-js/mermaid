<script setup lang="ts">
import { useData } from 'vitepress';
import { onMounted, ref, watch } from 'vue';
import type { SiteData } from '../v13Demo.js';
import V13Copy from './V13Copy.vue';
import V13Pane from './V13Pane.vue';

/** I3: the render.mjs, and what its two calls return, rendered live with the same option. */

const props = defineProps<{ data: SiteData }>();

const SOURCE = 'flowchart LR\n  A[Browser] --> B[API] --> C[(Database)]';

const SCRIPT = `import mermaid from 'mermaid';

const source = \`${SOURCE}\`;

const { svg } = await mermaid.render('demo', source);
const { text } = await mermaid.render('demo', source, {
  format: 'ascii',
});

console.log(text);`;

const { isDark } = useData();

const pane = ref<InstanceType<typeof V13Pane>>();
const text = ref('');
const failure = ref('');

const render = async () => {
  try {
    const reply = await pane.value!.request('render', { source: SOURCE, format: 'ascii' });
    text.value = reply.text ?? '';
    failure.value = '';
  } catch (e) {
    failure.value = (e as { message?: string }).message ?? String(e);
  }
};

watch(isDark, () => requestAnimationFrame(render));

onMounted(render);
</script>

<template>
  <section id="text-output" class="v13-section">
    <h2 class="v13-h2">From source to SVG or ASCII</h2>
    <p class="v13-lead">
      Render diagrams in Node.js, Deno or a worker without a browser. Set <code>format</code> to
      <code>'ascii'</code> for a diagram you can paste into a terminal or code comment.
    </p>

    <div class="v13-grid v13-grid-2 terminal">
      <div class="v13-col">
        <div class="v13-label">
          render.mjs <V13Copy :text="SCRIPT" label="Copy Node.js example" />
        </div>
        <pre class="v13-output"><code>{{ SCRIPT }}</code></pre>
      </div>

      <div class="v13-col">
        <div class="v13-label">ASCII output <V13Copy :text="text" label="Copy ASCII output" /></div>
        <pre v-if="!failure" class="v13-output v13-text-output">{{ text || 'Loading…' }}</pre>
        <p v-else class="v13-error" role="alert">{{ failure }}</p>
      </div>
    </div>

    <V13Pane ref="pane" side="v13" :version="props.data.versions.v13" hidden />

    <p class="v13-note">This example runs in your browser. v12 only supports SVG output.</p>
  </section>
</template>

<style scoped>
.terminal {
  gap: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  overflow: hidden;
}

.terminal .v13-col {
  gap: 0;
}
.terminal .v13-col:first-child {
  background: #1c1d26;
  color: #f1eff9;
}
.terminal .v13-col:first-child .v13-label {
  background: #242530;
  color: #dddde8;
}
.terminal .v13-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  background: var(--v13-surface);
  padding: 10px 18px;
}

.terminal .v13-output {
  padding: 18px;
  color: inherit;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.v13-text-output {
  flex: 1;
  display: grid;
  align-items: center;
  justify-content: safe center;
  line-height: 1.2;
}
</style>
