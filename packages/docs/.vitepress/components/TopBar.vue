<script setup lang="ts">
import { onMounted, type Ref, ref } from 'vue';
import { getTopBarBanner, type TopBarBanner } from '../theme/topBarBanner.js';

const banner: Ref<TopBarBanner | undefined> = ref();

const getUtmSource = () => {
  const isMermaidAi = window?.location.hostname.endsWith('mermaid.ai');
  return isMermaidAi ? 'ai_open_source' : 'mermaid_js';
};

onMounted(() => {
  banner.value = getTopBarBanner(new Date(), getUtmSource());
});
</script>

<template>
  <div v-if="banner" class="top-bar">
    <a
      :href="banner.href"
      target="_blank"
      rel="noopener"
      class="unstyled no-tooltip plausible-event-name=bannerClick"
    >
      <svg class="branch" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M9 16h4q4 0 4-4v-1q0-4 4-4h3M13 16q4 0 4 4v1q0 4 4 4h3" />
        <rect x="2" y="12" width="8" height="8" rx="2" />
        <rect x="23" y="3" width="7" height="8" rx="2" />
        <circle cx="26.5" cy="25" r="3.6" />
      </svg>
      <span class="label">{{ banner.label }}</span>
      <span class="cta">
        {{ banner.button }}
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 13L13 3M4 3h9v9" />
        </svg>
      </span>
    </a>
  </div>
</template>

<style scoped>
.top-bar {
  --promo-color: #b50950;
  --promo-bg: #fff3f7;
  container-type: inline-size;
  margin-bottom: 26px;
}

.dark .top-bar {
  --promo-color: #ff90ba;
  --promo-bg: #311f2b;
}

.top-bar a {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 9px;
  background: var(--promo-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.48;
  text-decoration: none;
}

svg {
  width: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.65;
}

.branch {
  flex: none;
  width: 23px;
  stroke-width: 2;
  color: var(--promo-color);
}

.label {
  flex: 1;
  text-wrap: pretty;
}

.cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--promo-color);
  font-weight: 620;
  white-space: nowrap;
}

a:is(:hover, :focus-visible) .cta {
  text-decoration: underline;
}

@container (max-width: 550px) {
  .top-bar a {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 10px;
    padding: 14px 16px;
  }

  .branch {
    align-self: start;
    width: 19px;
  }

  .cta {
    grid-column: 2;
  }
}
</style>
