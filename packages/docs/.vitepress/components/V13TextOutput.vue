<script setup lang="ts">
import { useData } from 'vitepress';
import { onMounted, ref, watch } from 'vue';
import type { SiteData } from '../v13Demo.js';
import V13Pane from './V13Pane.vue';

/** I3: the Node script, and what its two calls return, rendered live with the same option. */

const props = defineProps<{ data: SiteData }>();

const SOURCE = 'flowchart LR\n  A[Browser] --> B[API] --> C[(Database)]';

const SCRIPT = `import mermaid from 'mermaid';

const source = ${JSON.stringify(SOURCE).replaceAll('"', "'")};

const { svg } = await mermaid.render('demo', source);
const { text } = await mermaid.render('demo', source, { format: 'ascii' });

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
    <h2 class="v13-h2">Renders anywhere, also as text</h2>
    <p class="v13-lead">
      v13 needs no DOM. The same call works in Node, Deno and workers, and can return plain text as
      well as SVG.
    </p>

    <div class="v13-grid v13-grid-3">
      <div class="v13-col">
        <span class="v13-label">Node script</span>
        <pre class="v13-output"><code>{{ SCRIPT }}</code></pre>
      </div>

      <div class="v13-col">
        <span class="v13-label">{{ props.data.versions.v12 }}, text output</span>
        <p class="v13-unavailable">
          <span class="v13-unavailable-mark" aria-hidden="true">✕</span>
          <strong>Not available</strong>
          <span>{{ props.data.versions.v12 }} returns SVG only, and only in a browser.</span>
        </p>
      </div>

      <div class="v13-col">
        <span class="v13-label">{{ props.data.versions.v13 }}, text output</span>
        <pre v-if="!failure" class="v13-output v13-text-output">{{ text || 'Loading…' }}</pre>
        <p v-else class="v13-error" role="alert">{{ failure }}</p>
      </div>
    </div>

    <V13Pane ref="pane" side="v13" :version="props.data.versions.v13" hidden />

    <p class="v13-note">
      The text is rendered in this page by {{ props.data.versions.v13 }}, with
      <code>format: 'ascii'</code>.
    </p>
  </section>
</template>

<style scoped>
.v13-text-output {
  flex: 1;
  line-height: 1.2;
}
</style>
