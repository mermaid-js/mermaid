<script setup lang="ts">
import { useRoute } from 'vitepress';
import { computed, onMounted, onUnmounted, type Ref, ref } from 'vue';
import { getTopBarBanner, type TopBarBanner } from '../theme/topBarBanner.js';

const BANNER_CHECK_INTERVAL_MS = 30_000;

const banner: Ref<TopBarBanner | undefined> = ref();
const route = useRoute();
let interval: ReturnType<typeof setInterval> | undefined;

const isHomePage = computed(() => {
  return route.path === '/';
});

const getUtmSource = () => {
  const isMermaidAi = window?.location.hostname.endsWith('mermaid.ai');
  return isMermaidAi ? 'ai_open_source' : 'mermaid_js';
};

const updateBanner = () => {
  banner.value = getTopBarBanner(new Date(), getUtmSource());
  if (banner.value?.variant !== 'product-hunt' && interval) {
    clearInterval(interval);
    interval = undefined;
  }
};

onMounted(() => {
  updateBanner();
  if (banner.value?.variant === 'product-hunt') {
    interval = setInterval(updateBanner, BANNER_CHECK_INTERVAL_MS);
  }
});

onUnmounted(() => {
  if (interval) {
    clearInterval(interval);
  }
});
</script>

<template>
  <div
    v-if="banner"
    class="mb-4 w-full top-bar flex p-2"
    :class="banner.variant === 'product-hunt' ? 'bg-[#ff6154]' : 'bg-[#E0095F]'"
  >
    <p class="w-full tracking-wide" :class="isHomePage ? 'text-lg' : 'text-sm'">
      <a
        :href="banner.href"
        target="_blank"
        rel="noopener"
        class="unstyled flex justify-center items-center gap-3 no-tooltip text-white tracking-wide plausible-event-name=bannerClick"
      >
        <svg
          v-if="banner.variant === 'product-hunt'"
          class="hidden sm:block w-6 h-6 shrink-0"
          viewBox="0 0 40 40"
          aria-hidden="true"
        >
          <circle cx="20" cy="20" r="20" fill="#fff" />
          <path
            fill="#ff6154"
            d="M22.667 20H17v-6h5.667a3 3 0 0 1 0 6m0-10H13v20h4v-6h5.667a7 7 0 1 0 0-14"
          />
        </svg>
        <span class="font-semibold">{{ banner.label }}</span>
        <span
          class="shrink-0 rounded-lg p-1.5 px-4 font-semibold tracking-wide"
          :class="[
            isHomePage ? 'text-lg' : 'text-sm',
            banner.variant === 'product-hunt'
              ? 'bg-white text-[#ff6154] hover:bg-white/90'
              : 'bg-[#1E1A2E] text-white',
          ]"
        >
          {{ banner.button }}
        </span>
      </a>
    </p>
  </div>
</template>
