<script setup lang="ts">
import { computed } from 'vue';
import type { SiteData } from '../v13Demo.js';
import V13Errors from './V13Errors.vue';
import V13Race from './V13Race.vue';
import V13Size from './V13Size.vue';
import V13TextOutput from './V13TextOutput.vue';
import V13Theming from './V13Theming.vue';

/** The integrator tab (`/v13/`): for a developer who ships Mermaid inside a product. */

const props = defineProps<{ data: SiteData }>();

// Each line of "Also changed" links to its section of the migration guide.
const guide = (anchor: string) => `${props.data.links.migration ?? ''}#${anchor}`;

const installLine = computed(() =>
  props.data.released ? 'npm install mermaid' : 'npm install mermaid@v13-beta --save-exact'
);

const SNIPPET = `import mermaid from 'mermaid';

mermaid.initialize({ startOnLoad: false });
const { svg } = await mermaid.render('demo', 'flowchart LR\\n  A --> B');
document.querySelector('#out').innerHTML = svg;`;
</script>

<template>
  <V13Race :data="props.data" />
  <V13Size :data="props.data" />
  <V13TextOutput :data="props.data" />
  <V13Theming :data="props.data" />
  <V13Errors :data="props.data" />

  <section id="also-changed" class="v13-section">
    <h2 class="v13-h2">Also changed</h2>
    <ul class="v13-list">
      <li>
        <strong>Labels are SVG text by default.</strong> Basic formatting tags (<code>b</code>,
        <code>i</code>, <code>u</code>, <code>s</code>, <code>sub</code>, <code>sup</code>,
        <code>br</code>) are applied; any other tag is shown as text. This closes a common route for
        injected markup. Products that need full HTML in labels add the HTML labels plugin.
        <a :href="guide('labels-and-text')">Labels and text</a>
      </li>
      <li>
        DOMPurify is no longer part of the core. <code>securityLevel</code> is
        <code>strict</code> by default, with <code>loose</code> and <code>stricter</code> available.
        <a :href="guide('securitylevel')">securityLevel</a>
      </li>
      <li>
        New resource limits: nodes, edges, depth, output length and layout work.
        <a :href="guide('limits')">Limits</a>
      </li>
      <li>
        ESM only, Node 20 or later. <code>mermaidAPI</code> is removed.
        <a :href="guide('public-api')">Public API</a>
      </li>
      <li>
        Icons, math and the hand-drawn look are plugins. A plugin takes effect only when it is
        registered in code. <a :href="guide('plugins-r-plug-5')">Plugins</a>
      </li>
      <li>
        v12 external diagram definitions do not run; external diagrams are v13 plugins.
        <a :href="guide('public-api')">Public API</a>
      </li>
    </ul>
  </section>

  <section id="get-it" class="v13-section">
    <h2 class="v13-h2">{{ props.data.released ? 'How to switch' : 'How to get it' }}</h2>
    <pre class="v13-output"><code>{{ installLine }}</code></pre>
    <pre class="v13-output"><code>{{ SNIPPET }}</code></pre>
    <ul class="v13-list">
      <li v-if="props.data.links.migration">
        <a :href="props.data.links.migration">Migration guide from v12 to v13</a>
      </li>
      <li><a :href="props.data.links.docs">v13 in the Mermaid docs</a></li>
      <li><a :href="props.data.links.discussion">v13 discussion on GitHub</a></li>
    </ul>
  </section>
</template>
