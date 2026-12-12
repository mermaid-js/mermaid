<script setup lang="ts">
import { withSiteBase } from '../theme/siteBase.js';

const diagrams = [
  { id: 'flowchart', label: 'Flowchart', color: '#dc286b' },
  { id: 'sequenceDiagram', label: 'Sequence', color: '#5766db' },
  { id: 'classDiagram', label: 'Class', color: '#16867a' },
  { id: 'stateDiagram', label: 'State', color: '#9552c5' },
  { id: 'entityRelationshipDiagram', label: 'Entity relationship', color: '#3475c5' },
  { id: 'gantt', label: 'Gantt', color: '#b66816' },
  { id: 'mindmap', label: 'Mindmap', color: '#c13f73' },
  { id: 'pie', label: 'Pie chart', color: '#0b8b87' },
];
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
        <!-- Simplified silhouettes keep even the smallest previews legible without loading parsers. -->
        <svg viewBox="0 0 160 80" aria-hidden="true" fill="none" stroke="currentColor"
          stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
          <g v-if="diagram.id === 'flowchart'">
            <path d="M42 40h20m36 0h9V18h11m-11 22v22h11" />
            <rect x="8" y="30" width="34" height="20" rx="10" />
            <path class="accent" d="M62 40l18-18 18 18-18 18z" />
            <rect x="118" y="8" width="34" height="20" rx="3" />
            <rect x="118" y="52" width="34" height="20" rx="3" />
          </g>
          <g v-else-if="diagram.id === 'sequenceDiagram'">
            <path d="M32 22v53m96-53v53" stroke-dasharray="3 4" />
            <rect class="accent" x="13" y="6" width="38" height="16" rx="3" />
            <rect class="accent" x="109" y="6" width="38" height="16" rx="3" />
            <path d="M32 37h94l-6-5m6 5-6 5m8 17H34l6-5m-6 5 6 5" />
          </g>
          <g v-else-if="diagram.id === 'classDiagram'">
            <rect class="accent" x="56" y="4" width="48" height="24" rx="3" />
            <rect x="11" y="50" width="48" height="26" rx="3" />
            <rect x="101" y="50" width="48" height="26" rx="3" />
            <path d="M56 15h48M11 61h48m42 0h48M35 50V40h90v10m-45-10v-4m-6 0h12l-6-8z" />
          </g>
          <g v-else-if="diagram.id === 'stateDiagram'">
            <circle cx="17" cy="40" r="6" fill="currentColor" />
            <rect class="accent" x="56" y="28" width="48" height="24" rx="9" />
            <circle cx="143" cy="40" r="9" /><circle cx="143" cy="40" r="4" fill="currentColor" />
            <path d="M24 40h30l-5-5m5 5-5 5m55-5h28l-5-5m5 5-5 5M69 28C59-1 101-1 91 26l-4-6m4 6 6-4" />
          </g>
          <g v-else-if="diagram.id === 'entityRelationshipDiagram'">
            <rect x="10" y="8" width="51" height="51" rx="3" />
            <rect class="accent" x="99" y="21" width="51" height="51" rx="3" />
            <path d="M10 22h51M19 32h25m-25 9h18m62-6h51m-42 10h25m-25 9h18M61 40h38m-30-6v12m30-13-10 7 10 7" />
          </g>
          <g v-else-if="diagram.id === 'gantt'">
            <path d="M11 6v66h140m-106-63v62m35-62v62m35-62v62" opacity=".4" />
            <rect class="accent" x="17" y="12" width="57" height="12" rx="3" />
            <rect x="45" y="34" width="61" height="12" rx="3" />
            <rect class="accent" x="90" y="56" width="50" height="12" rx="3" />
          </g>
          <g v-else-if="diagram.id === 'mindmap'">
            <path d="M28 15Q49 15 62 40Q49 65 28 65M98 40Q111 15 132 15M98 40Q111 65 132 65" />
            <circle class="accent" cx="80" cy="40" r="18" />
            <path d="M8 15h20M8 65h20m104-50h20m-20 50h20" stroke-width="5" />
          </g>
          <g v-else>
            <circle class="accent" cx="80" cy="40" r="33" />
            <path d="M80 7v33l29 16M80 40 55 62" />
            <path d="M80 7a33 33 0 0 1 29 49L80 40z" fill="currentColor" />
          </g>
        </svg>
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
svg {
  width: 100%;
  max-width: 164px;
  margin: 4px auto 21px;
  color: var(--vp-c-text-2);
}
.accent {
  fill: color-mix(in srgb, var(--accent) 18%, var(--vp-c-bg));
  stroke: color-mix(in srgb, var(--accent) 80%, var(--vp-c-text-1));
}
@media (max-width: 800px) {
  .gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .gallery a { padding: 12px; font-size: 0.85rem; }
  svg { max-width: 125px; margin-bottom: 14px; }
}
</style>
