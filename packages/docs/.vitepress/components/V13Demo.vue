<script setup lang="ts">
import rawSiteData from '../../public/v13-demo/site-data.json' with { type: 'json' };
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Author from './V13Author.vue';
import V13Hero from './V13Hero.vue';
import V13Integrator from './V13Integrator.vue';

/**
 * The v12 to v13 demo. Its two tabs are two real pages (`/v13/` and `/v13/authors`) that share
 * the hero, so each one can be linked to and statically rendered at build time.
 */

type Tab = 'integrator' | 'author';

defineProps<{ tab: Tab }>();

const tabs: { id: Tab; label: string; link: string }[] = [
  { id: 'integrator', label: 'I ship Mermaid in a product', link: '/v13/' },
  { id: 'author', label: 'I write diagrams', link: '/v13/authors' },
];

const data = rawSiteData as unknown as SiteData;
</script>

<template>
  <div class="v13-demo">
    <V13Hero :data="data" />

    <nav class="v13-tabs" aria-label="Audience">
      <a
        v-for="item in tabs"
        :key="item.id"
        class="v13-tab"
        :class="{ 'v13-tab-on': item.id === tab }"
        :href="withSiteBase(item.link)"
        :aria-current="item.id === tab ? 'page' : undefined"
      >
        {{ item.label }}
      </a>
      <a class="v13-tab v13-chip-action" :href="withSiteBase('/config/usage')">
        Read the v13 Guide →
      </a>
    </nav>

    <V13Integrator v-if="tab === 'integrator'" :data="data" />
    <V13Author v-else :data="data" />

    <p class="v13-footer">
      <template v-if="data.notPorted.length > 0">
        v13 ports every v12 diagram type except {{ data.notPorted.join(' and ') }}.
      </template>
      <template v-else>
        All v12 diagram types and layouts (including ZenUML and tidy-tree) are available in v13.
      </template>
      Live panes compare {{ data.versions.v12 }} and {{ data.versions.v13 }}. Reference
      measurements: {{ data.speed.measuredOn }}.
    </p>
  </div>
</template>

<!-- Not scoped: the sections of the demo share these classes. Everything is prefixed `v13-`. -->
<style>
.v13-demo {
  display: flex;
  flex-direction: column;
  gap: 40px;
  max-width: 1280px;
  min-height: 60vh;
  margin: 0 auto;
  padding: 32px 24px 64px;
}

.v13-tabs,
.v13-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.v13-tab,
.v13-chip {
  padding: 6px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  text-decoration: none;
}

.v13-chip {
  padding: 4px 14px;
  font-size: 0.875rem;
  cursor: pointer;
}

.v13-tab:hover,
.v13-chip:hover:not(:disabled) {
  color: var(--vp-c-text-1);
}

.v13-chip:disabled {
  opacity: 0.6;
  cursor: default;
}

.v13-tab-on,
.v13-chip-on {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.v13-chip-action {
  margin-left: auto;
}

.v13-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 32px;
  border-top: 1px solid var(--vp-c-divider);
}

.v13-h2 {
  font-size: 1.5rem;
  line-height: 1.25;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--vp-c-text-1);
}

.v13-lead {
  max-width: 70ch;
  color: var(--vp-c-text-2);
}

.v13-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

/* Below about 700px the panes stack: source, then v12, then v13. */
@media (min-width: 700px) {
  .v13-grid-2,
  .v13-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 960px) {
  .v13-grid-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.v13-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.v13-label {
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

.v13-note {
  font-size: 0.8125rem;
  color: var(--vp-c-text-2);
}

.v13-error {
  color: var(--vp-c-danger-1);
}

.v13-output {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  line-height: 1.5;
  white-space: pre;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
}

/* Where a version has nothing to show for a feature. */
.v13-unavailable {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 120px;
  margin: 0;
  padding: 12px;
  border: 1px dashed var(--vp-c-divider);
  border-radius: 8px;
  font-size: 0.875rem;
  text-align: center;
  color: var(--vp-c-text-2);
}

.v13-unavailable strong {
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.v13-unavailable-mark {
  font-size: 2rem;
  line-height: 1;
  color: var(--vp-c-danger-1);
}

.v13-output-empty {
  font-family: var(--vp-font-family-base);
  color: var(--vp-c-text-2);
}

.v13-demo code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.875em;
}

.v13-demo :not(pre) > code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
}

.v13-demo a:not(.v13-tab) {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.v13-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 78ch;
  padding-left: 1.2em;
  list-style: disc;
}

.v13-details {
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}

.v13-details summary {
  cursor: pointer;
  color: var(--vp-c-brand-1);
}

.v13-details p {
  max-width: 78ch;
  margin-top: 8px;
}

.v13-footer {
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}
</style>
