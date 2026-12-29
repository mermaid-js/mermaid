<script setup lang="ts">
import { useEventListener, useResizeObserver } from '@vueuse/core';
import { nextTick, onMounted, onUnmounted, type Ref, ref } from 'vue';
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
const barEl = ref<HTMLElement | null>(null);
let interval: ReturnType<typeof setInterval> | undefined;
let lastOffset = -1;

const getUtmSource = () => {
  const isMermaidAi = window?.location.hostname.endsWith('mermaid.ai');
  return isMermaidAi ? 'ai_open_source' : 'mermaid_js';
};

const syncTopBarOffset = () => {
  if (!barEl.value) return;
  const visibleHeight = Math.max(0, Math.ceil(barEl.value.getBoundingClientRect().bottom));
  if (visibleHeight === lastOffset) return;
  lastOffset = visibleHeight;
  document.documentElement.style.setProperty('--top-bar-offset', `${visibleHeight}px`);
};

useResizeObserver(barEl, syncTopBarOffset);
useEventListener(() => (typeof window !== 'undefined' ? window : null), 'scroll', syncTopBarOffset, {
  passive: true,
});

onMounted(() => {
  banners.value = getTopBarBanners(getUtmSource());
  index.value = Math.floor(Math.random() * banners.value.length);
  void nextTick(syncTopBarOffset);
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
  document.documentElement.style.removeProperty('--top-bar-offset');
});
</script>

<template>
  <div
    ref="barEl"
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

<style>
:root {
  --top-bar-offset: 40px;
}

/* Keep the top bar in normal flow so it scrolls away naturally while the navbar sticks cleanly. */
@media (min-width: 960px) {
  div.Layout > .VPNav {
    position: sticky;
    top: var(--vp-layout-top-height, 0px);
  }

  div.Layout > .VPContent {
    padding-top: 0;
  }

  div.Layout > .VPSidebar {
    top: calc(var(--vp-layout-top-height, 0px) + var(--top-bar-offset, 0px));
  }
}

div.Layout .VPNavScreen {
  top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + var(--top-bar-offset, 0px));
}
</style>

<style scoped>
.top-bar {
  --promo-color: #b50950;
  --promo-bg: #fff3f7;
  --promo-border: color-mix(in srgb, var(--promo-color) 16%, transparent);
  position: relative;
  z-index: var(--vp-z-index-layout-top);
  container-type: inline-size;
  display: grid;
  width: 100%;
  min-height: 40px;
  background: var(--promo-bg);
  border-bottom: 1px solid var(--promo-border);
}

.dark .top-bar {
  --promo-color: #ff90ba;
  --promo-bg: #311f2b;
  --promo-border: color-mix(in srgb, var(--promo-color) 20%, transparent);
}

.top-bar a {
  grid-area: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 9px 16px;
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  text-decoration: none;
  /* The outgoing banner goes at once, so the text on screen is always the link a click opens. */
  opacity: 0;
  visibility: hidden;
}

/* Only the incoming banner fades. Reduced motion needs no rule: the banner does not rotate. */
.top-bar a.active {
  opacity: 1;
  visibility: visible;
  transition: opacity 0.6s;
}

svg {
  width: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.65;
}

.branch {
  flex: none;
  width: 21px;
  stroke-width: 2;
  color: var(--promo-color);
}

.label {
  text-wrap: pretty;
}

.cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--promo-color);
  font-weight: 620;
  white-space: nowrap;
}

a:is(:hover, :focus-visible) .cta {
  text-decoration: underline;
}

@container (max-width: 600px) {
  .top-bar a {
    display: grid;
    grid-template-columns: auto 1fr;
    align-content: center;
    align-items: center;
    gap: 4px 10px;
    padding: 8px 14px;
    font-size: 12.5px;
    line-height: 1.35;
  }

  .branch {
    align-self: start;
    width: 18px;
  }

  .cta {
    grid-column: 2;
  }
}
</style>
