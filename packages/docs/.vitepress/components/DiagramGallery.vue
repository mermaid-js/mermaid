<script setup lang="ts">
import DiagramThumbnail, { popularDiagrams as diagrams } from '../theme/DiagramThumbnail.vue';
import { withSiteBase } from '../theme/siteBase.js';
</script>

<template>
  <section aria-labelledby="diagram-types">
    <div class="gallery-heading">
      <h2 id="diagram-types">Explore diagram types</h2>
      <a :href="withSiteBase('/syntax/all-examples')">All examples →</a>
    </div>
    <div class="gallery">
      <a
        v-for="diagram in diagrams"
        :key="diagram.id"
        :href="withSiteBase('/syntax/' + diagram.id)"
        :style="{ '--accent': diagram.color }"
      >
        <DiagramThumbnail :id="diagram.id" />
        <span>{{ diagram.label }} <span aria-hidden="true">→</span></span>
      </a>
    </div>
  </section>
</template>

<style scoped>
.gallery-heading, .gallery a > span {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.gallery-heading {
  margin-bottom: 18px;
  flex-wrap: wrap;
}
h2 {
  font-size: clamp(1.3rem, 4vw, 1.65rem);
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.gallery-heading a {
  font-size: 0.9rem;
  color: var(--vp-c-brand-1);
  font-weight: 600;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.gallery a {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 18px;
  border-radius: 14px;
  border: 1px solid var(--vp-c-divider);
  background:
    linear-gradient(transparent 55%, var(--vp-c-bg) 80%),
    var(--hs-dot-grid),
    color-mix(in srgb, var(--accent) 5%, var(--vp-c-bg));
  font-size: 0.94rem;
  line-height: 1.25;
  font-weight: 600;
}
.gallery a:hover, .gallery a:focus-visible {
  border-color: var(--accent);
  color: var(--vp-c-brand-1);
}
.gallery a span span {
  color: var(--vp-c-text-2);
}
.gallery :deep(svg) {
  width: 100%;
  max-width: 164px;
  margin: 4px auto 21px;
  color: var(--vp-c-text-2);
}
@media (max-width: 800px) {
  .gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .gallery a { padding: 12px; font-size: 0.85rem; }
  .gallery :deep(svg) { max-width: 125px; margin-bottom: 14px; }
}
</style>
