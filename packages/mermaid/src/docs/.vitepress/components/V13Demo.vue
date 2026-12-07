<script setup lang="ts">
import { withSiteBase } from '../theme/siteBase.js';
import V13Hero from './V13Hero.vue';

type Tab = 'integrator' | 'author';

defineProps<{ tab: Tab }>();

// The two tabs are two real pages that share the hero, so each one can be linked to.
const tabs: { id: Tab; label: string; link: string }[] = [
  { id: 'integrator', label: 'I ship Mermaid in a product', link: '/v13/' },
  { id: 'author', label: 'I write diagrams', link: '/v13/authors' },
];
</script>

<template>
  <div class="v13-demo">
    <V13Hero />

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
    </nav>

    <p class="v13-footer">v13 does everything v12 does except ZenUML and tidy-tree.</p>
  </div>
</template>

<style scoped>
.v13-demo {
  display: flex;
  flex-direction: column;
  gap: 32px;
  max-width: 1280px;
  margin: 0 auto;
  padding: 32px 24px 64px;
}

.v13-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.v13-tab {
  padding: 6px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--vp-c-text-2);
  text-decoration: none;
}

.v13-tab:hover {
  color: var(--vp-c-text-1);
}

.v13-tab-on {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.v13-footer {
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}
</style>
