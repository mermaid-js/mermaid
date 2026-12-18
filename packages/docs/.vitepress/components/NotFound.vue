<script setup lang="ts">
import { computed } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import packageJson from '../../../mermaid/package.json' with { type: 'json' };
import { getArchivedFallbackPage } from '../versionedDocs.js';

declare const __DOCS_HOSTNAME__: string;
declare const __DOCS_SITE_URL__: string;

const { site } = useData();
const route = useRoute();

const fallback = computed(() => {
  const { base } = site.value;
  const relPath = route.path.startsWith(base) ? route.path.slice(base.length) : route.path;
  return getArchivedFallbackPage(
    packageJson.version,
    __DOCS_HOSTNAME__,
    __DOCS_SITE_URL__,
    relPath
  );
});
</script>

<template>
  <div class="NotFound">
    <p class="code">404</p>
    <h1 class="title">PAGE NOT FOUND</h1>
    <div class="divider" />
    <p v-if="fallback" class="quote">
      This page may have moved or been removed in the latest version. Looking for Mermaid v{{
        fallback.major
      }}?
    </p>
    <div class="action">
      <a v-if="fallback" class="link" :href="fallback.url" target="_self">
        Open this page in the v{{ fallback.major }} docs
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
  max-width: 340px;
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
}
</style>
