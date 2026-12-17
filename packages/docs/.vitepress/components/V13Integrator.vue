<script setup lang="ts">
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Ast from './V13Ast.vue';
import V13Copy from './V13Copy.vue';
import V13Errors from './V13Errors.vue';
import V13Race from './V13Race.vue';
import V13Size from './V13Size.vue';
import V13TextOutput from './V13TextOutput.vue';
import V13Theming from './V13Theming.vue';

/** The integrator tab (`/v13/`): for a developer who ships Mermaid inside a product. */

const props = defineProps<{ data: SiteData }>();

const resolveLink = (href: string) => (href.startsWith('/') ? withSiteBase(href) : href);
// Each line of "What changes when you upgrade" links to its section of the migration guide.
const guide = (anchor: string) =>
  `${resolveLink(props.data.links.migration ?? '/config/migration')}#${anchor}`;

const installLine = 'npm install mermaid';

const SNIPPET = `import mermaid from 'mermaid';

mermaid.initialize({ startOnLoad: false });
const el = document.createElement('div');
document.body.append(el);
const source = 'flowchart LR\\n  A --> B';
const { svg, bindFunctions } = await mermaid.render('demo', source);
el.innerHTML = svg;
bindFunctions?.(el);`;
</script>

<template>
  <V13Race :data="props.data" />
  <V13Size :data="props.data" />
  <V13TextOutput :data="props.data" />
  <V13Theming :data="props.data" />
  <V13Errors :data="props.data" />
  <V13Ast :data="props.data" />

  <section id="also-changed" class="v13-section">
    <h2 class="v13-h2">What changes when you upgrade</h2>
    <ul class="v13-list">
      <li>
        <strong>SVG labels.</strong> Basic formatting tags (<code>b</code>, <code>i</code>,
        <code>u</code>, <code>s</code>, <code>sub</code>, <code>sup</code>, <code>br</code>) still
        work. Other tags appear as text unless you add the HTML labels plugin.
        <a :href="guide('labels-and-text')">Labels and text</a>
      </li>
      <li>
        <strong>Security defaults.</strong> The core no longer uses DOMPurify.
        <code>securityLevel</code> defaults to <code>strict</code>. You can also choose
        <code>loose</code> or <code>stricter</code>.
        <a :href="guide('securitylevel')">Security settings</a>
      </li>
      <li>
        <strong>Resource limits.</strong> v13 limits nodes, edges, depth, output length and layout
        work.
        <a :href="guide('limits')">Limits</a>
      </li>
      <li>
        <strong>Runtime.</strong> v13 requires ESM and Node 20 or later. The
        <code>mermaidAPI</code> object has been removed.
        <a :href="guide('public-api')">Public API</a>
      </li>
      <li>
        <strong>Optional plugins.</strong> Register icons, math and the hand-drawn look in your
        code.
        <a :href="guide('plugins')">Plugins</a>
      </li>
      <li>
        <strong>External diagrams.</strong> Convert v12 external diagram definitions into v13
        plugins.
        <a :href="guide('public-api')">Public API</a>
      </li>
    </ul>
  </section>

  <section id="get-it" class="v13-section">
    <div class="install-intro">
      <h2 class="v13-h2">Switch to <em>v13</em></h2>
      <p>
        Install Mermaid, then run this example in a browser module. It adds a flowchart to your
        page.
      </p>
      <ul class="v13-links">
        <li v-if="props.data.links.migration">
          <a :href="resolveLink(props.data.links.migration)">Migration guide →</a>
        </li>
        <li><a :href="resolveLink(props.data.links.docs)">Install &amp; JS API →</a></li>
        <li><a :href="props.data.links.discussion">Discuss v13 on GitHub ↗</a></li>
      </ul>
    </div>

    <div class="install-code">
      <div class="install-line">
        <code>{{ installLine }}</code>
        <V13Copy :text="installLine" label="Copy install command" />
      </div>
      <div class="install-line">
        <span>browser.mjs</span>
        <V13Copy :text="SNIPPET" label="Copy browser example" />
      </div>
      <pre class="v13-output"><code>{{ SNIPPET }}</code></pre>
    </div>
  </section>
</template>

<style scoped>
#get-it {
  display: grid;
  grid-template-columns: minmax(0, 0.75fr) minmax(0, 1.25fr);
  gap: 6%;
  align-items: center;
}

.install-intro p {
  margin: 16px 0;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.install-intro .v13-links {
  flex-direction: column;
  align-items: flex-start;
}

.install-code {
  border-radius: 14px;
  background: #1c1d26;
  color: #f1eff9;
  overflow: hidden;
}

.install-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 16px;
  background: #242530;
  font-size: 0.875rem;
}

.install-line:first-child {
  background: transparent;
  padding-block: 16px;
}

.install-line span {
  font: 0.8125rem var(--vp-font-family-mono);
}

.install-code .install-line code,
.install-code .v13-output {
  background: transparent;
  color: inherit;
  border: none;
  white-space: pre;
  overflow: auto;
  font-size: 0.8125rem;
}

.install-code .v13-output {
  padding: 16px;
}

@media (max-width: 799px) {
  #get-it {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
  .install-intro .v13-links {
    flex-direction: row;
  }
}
</style>
