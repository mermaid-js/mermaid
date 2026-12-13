<script setup lang="ts">
import rawSiteData from '../../public/v13-demo/site-data.json' with { type: 'json' };
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Author from './V13Author.vue';
import V13Hero from './V13Hero.vue';
import V13Integrator from './V13Integrator.vue';
import V13Release from './V13Release.vue';

/**
 * The v12 to v13 demo. Its two tabs are two real pages (`/v13/` and `/v13/authors`) that share
 * the hero, so each one can be linked to and statically rendered at build time.
 */

type Tab = 'integrator' | 'author';

defineProps<{ tab: Tab }>();

const tabs: { id: Tab; label: string; link: string }[] = [
  { id: 'integrator', label: 'For developers', link: '/v13/#features' },
  { id: 'author', label: 'For diagram authors', link: '/v13/authors#features' },
];

const sections = {
  integrator: [
    ['your-diagram', 'Compare'],
    ['speed', 'Speed'],
    ['size', 'Bundle size'],
    ['text-output', 'Output'],
    ['theming', 'Themes'],
    ['errors', 'Errors'],
    ['also-changed', 'Migration'],
  ],
  author: [
    ['better-look', 'Layouts'],
    ['new-diagrams', 'JSON & YAML'],
    ['nested', 'Nesting'],
    ['text', 'Text output'],
    ['also-new', 'More changes'],
    ['your-diagram', 'Compare'],
  ],
};

const data = rawSiteData as unknown as SiteData;
</script>

<template>
  <div class="v13-demo">
    <V13Release :data="data" :authors="tab === 'author'" />

    <div id="features" class="v13-nav">
      <nav class="v13-tabs" aria-label="Audience">
        <a
          v-for="item in tabs"
          :key="item.id"
          class="v13-tab"
          :href="withSiteBase(item.link)"
          :aria-current="item.id === tab ? 'page' : undefined"
        >
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
            <path v-if="item.id === 'integrator'" d="m5 6-4 4 4 4m10-8 4 4-4 4M12 3 8 17" />
            <path v-else d="m3 13 10-10a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L7 17l-5 1 1-5Zm8-8 4 4" />
          </svg>
          {{ item.label }}
        </a>
      </nav>
      <nav class="v13-jumps" aria-label="On this page">
        <a v-for="[id, label] in sections[tab]" :key="id" :href="'#' + id">{{ label }}</a>
      </nav>
    </div>

    <V13Author v-if="tab === 'author'" :data="data" />
    <V13Hero :data="data" />
    <V13Integrator v-if="tab === 'integrator'" :data="data" />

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
  --v13-accent: #d00956;
  --v13-ink: #202027;
  --v13-tint: color-mix(in srgb, var(--v13-accent) 7%, var(--vp-c-bg));
  --v13-surface: color-mix(in srgb, var(--vp-c-bg-soft) 70%, var(--vp-c-bg));
  max-width: 1200px;
  padding: 0 24px 52px;
  margin: auto;
}

.dark .v13-demo {
  --v13-accent: #ff79ac;
  --v13-ink: #f5f4f7;
}

.v13-nav,
.v13-tabs,
.v13-tab,
.v13-jumps,
.v13-links,
.v13-chips {
  display: flex;
  align-items: center;
}

.v13-nav {
  justify-content: space-between;
  gap: 20px;
  padding: 10px 0;
  border-block: 1px solid var(--vp-c-divider);
  font-size: 0.875rem;
  font-weight: 550;
  color: var(--vp-c-text-2);
}

.v13-tabs {
  gap: 2px;
  padding: 4px;
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}

.v13-tab {
  gap: 7px;
  padding: 6px 13px;
  border-radius: 7px;
  white-space: nowrap;
}

.v13-tab svg {
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}

.v13-tab[aria-current] {
  color: var(--v13-ink);
  background: var(--vp-c-bg);
  box-shadow:
    0 1px 4px #0002,
    0 0 0 1px #00000008;
}

.v13-tab[aria-current] svg,
.v13-tab:hover,
.v13-jumps a:hover {
  color: var(--v13-accent);
}

.v13-jumps {
  gap: clamp(16px, 2vw, 32px);
  white-space: nowrap;
  overflow: auto;
}

.v13-jumps a {
  padding: 6px 0;
}

.v13-links {
  flex-wrap: wrap;
  gap: 8px 24px;
  font-size: 0.925rem;
  font-weight: 550;
}

.v13-chips {
  flex-wrap: wrap;
  gap: 6px;
}

.v13-chip {
  padding: 7px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 550;
  line-height: 1.45;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  cursor: pointer;
}

.v13-chip-on {
  border-color: transparent;
  background: var(--v13-ink);
  color: var(--vp-c-bg);
}

.v13-chip:disabled {
  cursor: default;
}

.v13-chip-action {
  margin-left: auto;
  color: var(--v13-accent);
}

.v13-chip-action:disabled {
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
}

.v13-chip:hover:not(:disabled, .v13-chip-on) {
  color: var(--v13-accent);
  border-color: currentColor;
}

.v13-demo :is(button, a, summary, input):focus-visible {
  outline: 2px solid var(--v13-accent);
  outline-offset: 2px;
}

.v13-jumps a:focus-visible {
  outline-offset: -2px;
}

.v13-section {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-top: 40px;
}

.v13-section + .v13-section {
  margin-top: 44px;
  border-top: 1px solid var(--vp-c-divider);
}

.v13-h2 {
  font-size: clamp(1.6rem, 3vw, 2.125rem);
  font-weight: 640;
  letter-spacing: -0.04em;
  line-height: 1.16;
  color: var(--v13-ink);
  text-wrap: balance;
}

.v13-h2 em {
  font-style: normal;
  color: var(--v13-accent);
}

.v13-lead {
  margin: -10px 0 4px;
  max-width: 76ch;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.v13-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

@media (min-width: 700px) {
  .v13-grid-2 {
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
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

.v13-note {
  font-size: 0.8125rem;
  color: var(--vp-c-text-2);
  overflow-wrap: anywhere;
}

.v13-error {
  color: var(--vp-c-danger-1);
  overflow-wrap: anywhere;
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

.v13-output-empty {
  font-family: var(--vp-font-family-base);
  color: var(--vp-c-text-2);
}

.v13-demo code {
  font-family: var(--vp-font-family-mono);
  font-size: inherit;
}

.v13-demo :not(pre) > code {
  font-size: 0.875em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
}

.v13-section a {
  color: var(--v13-accent);
  text-underline-offset: 3px;
}

.v13-demo :is(.v13-list, .v13-note) a,
.v13-section a:hover,
.v13-details summary:hover {
  text-decoration: underline;
}

.v13-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  line-height: 1.65;
  font-size: 0.9375rem;
  color: var(--vp-c-text-2);
}

.v13-list strong {
  color: var(--vp-c-text-1);
}

.v13-list li {
  padding: 10px 0;
  border-top: 1px solid var(--vp-c-divider);
}

@media (min-width: 800px) {
  .v13-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 40px;
  }
}

.v13-details {
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}

.v13-details summary {
  cursor: pointer;
  color: var(--v13-accent);
}

.v13-details p {
  max-width: 78ch;
  margin-top: 8px;
}

.v13-footer {
  margin-top: 44px;
  padding-top: 20px;
  line-height: 1.6;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}

@media (max-width: 975px) {
  .v13-nav {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding-bottom: 6px;
  }

  .v13-tabs {
    align-self: start;
  }
  .v13-jumps {
    gap: 22px;
  }
}

@media (max-width: 699px) {
  .v13-demo {
    padding: 0 16px 32px;
  }
  .v13-tabs {
    align-self: stretch;
  }
  .v13-tab {
    justify-content: center;
    flex: 1;
    padding-inline: 4px;
    gap: 5px;
  }
  .v13-nav {
    font-size: 0.8125rem;
    gap: 4px;
  }
  .v13-chip {
    padding: 7px 10px;
    font-size: 0.8125rem;
  }
  .v13-section {
    padding-top: 28px;
    gap: 15px;
  }
  .v13-section + .v13-section {
    margin-top: 32px;
  }
  .v13-lead {
    font-size: 0.9375rem;
    margin-top: -6px;
  }
}

@media (max-width: 370px) {
  .v13-tab svg {
    display: none;
  }
}
</style>
