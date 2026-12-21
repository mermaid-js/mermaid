<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  createBannerRotator,
  getBannerTrackingClasses,
  getTopBarBanners,
  type BannerRotator,
  type TopBarBanner,
} from '../theme/topBarBanner.js';

const BANNER_CHECK_INTERVAL_MS = 30_000;

const banners = ref<TopBarBanner[]>([]);
const index = ref(0);
let checkInterval: ReturnType<typeof setInterval> | undefined;
let rotator: BannerRotator | undefined;

const banner = computed<TopBarBanner | undefined>(() => banners.value[index.value]);

const getUtmSource = () => {
  const isMermaidAi = window?.location.hostname.endsWith('mermaid.ai');
  return isMermaidAi ? 'ai_open_source' : 'mermaid_js';
};

const updateBanners = () => {
  rotator?.stop();
  banners.value = getTopBarBanners(new Date(), getUtmSource());
  rotator = createBannerRotator(banners.value.length, (nextIndex) => {
    index.value = nextIndex;
  });
  if (banner.value?.variant !== 'product-hunt' && checkInterval) {
    clearInterval(checkInterval);
    checkInterval = undefined;
  }
};

onMounted(() => {
  updateBanners();
  if (banner.value?.variant === 'product-hunt') {
    checkInterval = setInterval(updateBanners, BANNER_CHECK_INTERVAL_MS);
  }
});

onUnmounted(() => {
  rotator?.stop();
  if (checkInterval) {
    clearInterval(checkInterval);
  }
});
</script>

<template>
  <div
    v-if="banner"
    class="top-bar"
    :class="{ 'product-hunt': banner.variant === 'product-hunt' }"
    @mouseenter="rotator?.pause()"
    @mouseleave="rotator?.resume()"
  >
    <Transition name="fade" mode="out-in">
      <a
        :key="banner.campaign ?? banner.href"
        :href="banner.href"
        target="_blank"
        rel="noopener"
        :class="['unstyled', 'no-tooltip', ...getBannerTrackingClasses(banner)]"
      >
        <svg
          v-if="banner.variant === 'product-hunt'"
          class="badge"
          viewBox="0 0 40 40"
          aria-hidden="true"
        >
          <circle cx="20" cy="20" r="20" fill="#ff6154" />
          <path
            fill="#fff"
            d="M22.667 20H17v-6h5.667a3 3 0 0 1 0 6m0-10H13v20h4v-6h5.667a7 7 0 1 0 0-14"
          />
        </svg>
        <svg v-else class="branch" viewBox="0 0 32 32" aria-hidden="true">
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
    </Transition>
  </div>
</template>

<style scoped>
.top-bar {
  --promo-color: #b50950;
  --promo-bg: #fff3f7;
  container-type: inline-size;
  margin-bottom: 26px;
  border-radius: 9px;
  background: var(--promo-bg);
}

.dark .top-bar {
  --promo-color: #ff90ba;
  --promo-bg: #311f2b;
}

.top-bar.product-hunt {
  --promo-color: #d94136;
  --promo-bg: #fff4f2;
}

.dark .top-bar.product-hunt {
  --promo-color: #ff8a80;
  --promo-bg: #35201e;
}

.top-bar a {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 9px;
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.48;
  text-decoration: none;
}

@media (prefers-reduced-motion: no-preference) {
  .fade-enter-active,
  .fade-leave-active {
    transition: opacity 0.25s ease;
  }

  .fade-enter-from,
  .fade-leave-to {
    opacity: 0;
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

.badge {
  flex: none;
  width: 23px;
  stroke: none;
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

  .branch,
  .badge {
    align-self: start;
    width: 19px;
  }

  .cta {
    grid-column: 2;
  }
}
</style>
