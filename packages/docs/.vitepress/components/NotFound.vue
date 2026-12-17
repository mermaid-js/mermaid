<script setup lang="ts">
import { computed } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import { legacyMajors, legacyPageUrl } from '../legacyVersions.js';

declare const __DOCS_SITE_URL__: string;

const { site } = useData();
const route = useRoute();

const [major] = legacyMajors;
const legacyLink = computed(() => {
  if (major === undefined) {
    return undefined;
  }
  const { base } = site.value;
  const path = route.path.startsWith(base) ? route.path.slice(base.length) : route.path;
  return legacyPageUrl(major, __DOCS_SITE_URL__, path);
});
</script>

<template>
  <div class="NotFound">
    <p class="code">404</p>
    <h1 class="title">PAGE NOT FOUND</h1>
    <div class="divider" />
    <p v-if="legacyLink" class="quote">
      This page may have moved or been removed in the latest version. Looking for Mermaid v{{
        major
      }}?
    </p>
    <div class="action">
      <a v-if="legacyLink" class="link" :href="legacyLink" target="_self">
        Open this page in the v{{ major }} docs
      </a>
      <a class="link" :href="withBase('/')" aria-label="go to home">Take me home</a>
    </div>
  </div>
</template>

<style scoped>
.NotFound {
  padding: 64px 24px 96px;
  text-align: center;
}

@media (min-width: 768px) {
  .NotFound {
    padding: 96px 32px 168px;
  }
}

.code {
  line-height: 64px;
  font-size: 64px;
  font-weight: 600;
}

.title {
  padding-top: 12px;
  letter-spacing: 2px;
  line-height: 20px;
  font-size: 20px;
  font-weight: 700;
}

.divider {
  margin: 24px auto 18px;
  width: 64px;
  height: 1px;
  background-color: var(--vp-c-divider);
}

.quote {
  margin: 0 auto;
  max-width: 320px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-2);
}

.action {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  padding-top: 20px;
}

.link {
  display: inline-block;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 16px;
  padding: 3px 16px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
  transition:
    border-color 0.25s,
    color 0.25s;
}

.link:hover {
  border-color: var(--vp-c-brand-2);
  color: var(--vp-c-brand-2);
}
</style>
