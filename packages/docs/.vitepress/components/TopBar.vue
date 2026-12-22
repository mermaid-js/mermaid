<script setup lang="ts">
import { onMounted, onUnmounted, type Ref, ref } from 'vue';
import {
  getTopBarBanners,
  TOP_BAR_BANNER_ROTATION_MS,
  type TopBarBanner,
} from '../theme/topBarBanner.js';

// Filled in on mount: the links depend on the hostname and the first banner is random.
const banners: Ref<TopBarBanner[]> = ref([]);
const index = ref(0);
// Hover and keyboard focus each pause the rotation, and it resumes only once both are gone.
const isHovered = ref(false);
const hasFocus = ref(false);
let interval: ReturnType<typeof setInterval> | undefined;

const getUtmSource = () => {
  const isMermaidAi = window?.location.hostname.endsWith('mermaid.ai');
  return isMermaidAi ? 'ai_open_source' : 'mermaid_js';
};

onMounted(() => {
  banners.value = getTopBarBanners(getUtmSource());
  index.value = Math.floor(Math.random() * banners.value.length);
  // Visitors who prefer reduced motion keep the banner they started on (WCAG 2.2.2). Read on
  // every tick, so changing the setting takes effect without a reload.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  interval = setInterval(() => {
    if (!isHovered.value && !hasFocus.value && !reducedMotion.matches) {
      index.value = (index.value + 1) % banners.value.length;
    }
  }, TOP_BAR_BANNER_ROTATION_MS);
});

onUnmounted(() => {
  clearInterval(interval);
});
</script>

<template>
  <div
    v-if="banners.length"
    class="top-bar"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
    @focusin="hasFocus = true"
    @focusout="hasFocus = false"
  >
    <!-- Every banner sits in the same grid cell, so the bar keeps the height of the tallest. -->
    <a
      v-for="(banner, bannerIndex) in banners"
      :key="banner.campaign"
      :href="banner.href"
      target="_blank"
      rel="noopener"
      class="unstyled no-tooltip plausible-event-name=bannerClick"
      :class="[`plausible-event-campaign=${banner.campaign}`, { active: bannerIndex === index }]"
      :inert="bannerIndex !== index"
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
  display: grid;
  margin-bottom: 26px;
  border-radius: 9px;
  background: var(--promo-bg);
}

.dark .top-bar {
  --promo-color: #ff90ba;
  --promo-bg: #311f2b;
}

.top-bar a {
  grid-area: 1 / 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.48;
  text-decoration: none;
  opacity: 0;
  visibility: hidden;
  /* Both banners are visible during the fade: only the active one takes clicks. */
  pointer-events: none;
  transition:
    opacity 0.6s,
    visibility 0.6s;
}

.top-bar a.active {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

@media (prefers-reduced-motion: reduce) {
  .top-bar a {
    transition: none;
  }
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
