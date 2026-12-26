<script lang="ts">
export const popularDiagrams = [
  { type: 'flowchart', id: 'flowchart', label: 'Flowchart', color: '#dc286b' },
  { type: 'sequence', id: 'sequenceDiagram', label: 'Sequence', color: '#5766db' },
  { type: 'class', id: 'classDiagram', label: 'Class', color: '#16867a' },
  { type: 'state', id: 'stateDiagram', label: 'State', color: '#9552c5' },
  { type: 'er', id: 'entityRelationshipDiagram', label: 'Entity relationship', color: '#3475c5' },
  { type: 'gantt', id: 'gantt', label: 'Gantt', color: '#b66816' },
  { type: 'mindmap', id: 'mindmap', label: 'Mindmap', color: '#c13f73' },
  { type: 'pie', id: 'pie', label: 'Pie chart', color: '#0b8b87' },
];
</script>

<script setup lang="ts">
withDefaults(defineProps<{ id: string; strokeWidth?: number }>(), { strokeWidth: 1.7 });
</script>
<template>
  <!-- Simplified silhouettes keep even the smallest previews legible without loading parsers. -->
  <svg
    viewBox="0 0 160 80"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linejoin="round"
    stroke-linecap="round"
  >
    <g v-if="id === 'flowchart'">
      <path d="M40 40h23M97 40h8V16h14m-14 24v24h14M114 12l4 4-4 4m0 40 4 4-4 4" />
      <rect class="plain" x="5" y="30" width="35" height="20" rx="10" />
      <path class="accent" d="M63 40l17-17 17 17-17 17z" />
      <rect class="plain" x="119" y="6" width="36" height="20" rx="3" />
      <rect class="plain" x="119" y="54" width="36" height="20" rx="3" />
    </g>
    <g v-else-if="id === 'sequenceDiagram'">
      <path d="M32 22v53m96-53v53" stroke-dasharray="3 4" />
      <rect class="accent" x="13" y="6" width="38" height="16" rx="3" />
      <rect class="accent" x="109" y="6" width="38" height="16" rx="3" />
      <path d="M32 37h94l-6-5m6 5-6 5m8 17H34l6-5m-6 5 6 5" />
    </g>
    <g v-else-if="id === 'classDiagram'">
      <path d="M35 49v-9h90v9M80 40v-5m-6 0h12l-6-8z" />
      <rect class="accent" x="55" y="3" width="50" height="24" rx="4" />
      <rect class="plain" x="10" y="49" width="50" height="27" rx="3" />
      <rect class="plain" x="100" y="49" width="50" height="27" rx="3" />
      <path d="M55 15h50M10 61h50m40 0h50" />
    </g>
    <g v-else-if="id === 'stateDiagram'">
      <circle cx="17" cy="40" r="6" fill="currentColor" />
      <rect class="accent" x="56" y="28" width="48" height="24" rx="9" />
      <circle cx="143" cy="40" r="9" />
      <circle cx="143" cy="40" r="4" fill="currentColor" />
      <path d="M24 40h30l-5-5m5 5-5 5m55-5h28l-5-5m5 5-5 5M69 28C59-1 101-1 91 26l-4-6m4 6 6-4" />
    </g>
    <g v-else-if="id === 'entityRelationshipDiagram'">
      <rect x="10" y="8" width="51" height="51" rx="3" />
      <rect class="accent" x="99" y="21" width="51" height="51" rx="3" />
      <path
        d="M10 22h51M19 32h25m-25 9h18m62-6h51m-42 10h25m-25 9h18M61 40h38m-30-6v12m30-13-10 7 10 7"
      />
    </g>
    <g v-else-if="id === 'gantt'">
      <path d="M9 6v67h143M44 7v66M80 7v66M116 7v66" opacity=".38" />
      <rect class="accent" x="15" y="10" width="54" height="13" rx="4" />
      <rect class="plain" x="44" y="31" width="66" height="13" rx="3" />
      <rect class="accent" x="92" y="52" width="51" height="13" rx="4" />
    </g>
    <g v-else-if="id === 'mindmap'">
      <path
        stroke="var(--strong)"
        d="M80 40Q44 40 30 13M80 40Q44 40 30 67M80 40Q116 40 130 13M80 40Q116 40 130 67M21 40H139"
      />
      <g fill="var(--medium)" stroke="var(--strong)">
        <circle cx="26" cy="13" r="9" />
        <circle cx="26" cy="67" r="9" />
        <circle cx="134" cy="13" r="9" />
        <circle cx="134" cy="67" r="9" />
      </g>
      <circle class="accent" cx="15" cy="40" r="9" />
      <circle class="accent" cx="145" cy="40" r="9" />
      <rect x="55" y="25" width="50" height="30" rx="15" fill="var(--strong)" stroke="none" />
    </g>
    <g v-else>
      <circle class="accent" cx="56" cy="40" r="33" />
      <path d="M56 7a33 33 0 0 1 33 33H56z" fill="var(--strong)" stroke="var(--strong)" />
      <path d="M56 40H89A33 33 0 0 1 33 64Z" fill="var(--medium)" stroke="var(--strong)" />
      <g stroke="none">
        <rect x="106" y="16" width="10" height="10" rx="2" fill="var(--strong)" />
        <rect x="106" y="35" width="10" height="10" rx="2" fill="var(--medium)" />
        <rect x="106" y="54" width="10" height="10" rx="2" fill="var(--light)" />
      </g>
      <path d="M123 21h21m-21 19h15m-15 19h25" />
    </g>
  </svg>
</template>
<style scoped>
svg {
  --light: color-mix(in srgb, var(--accent) 20%, var(--vp-c-bg));
  --medium: color-mix(in srgb, var(--accent) 48%, var(--vp-c-bg));
  --strong: color-mix(in srgb, var(--accent) 82%, var(--vp-c-text-1));
}

.plain {
  fill: var(--vp-c-bg);
}

.accent {
  fill: color-mix(in srgb, var(--accent) 18%, var(--vp-c-bg));
  stroke: color-mix(in srgb, var(--accent) 80%, var(--vp-c-text-1));
}
</style>
