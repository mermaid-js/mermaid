<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core';
import { useData } from 'vitepress';
import { nextTick, onMounted, ref, watch } from 'vue';
import { buildExampleConfig } from '../theme/exampleConfig.js';
import { render } from '../theme/mermaid.js';

const props = defineProps<{ code: string }>();
const expanded = defineModel<boolean>('expanded', { required: true });
const { isDark } = useData();
const viewport = ref<HTMLElement>();
const canvas = ref<HTMLElement>();
const svg = ref('');
const error = ref(false);
const scale = ref(1);
const pannable = ref(false);
let manual = false;
let drag: { x: number; y: number } | undefined;

// Started on mount: the first run is immediate, and there is no `requestAnimationFrame` when
// the page is rendered on the server.
onMounted(() => {
  watch(
    [() => props.code, isDark],
    ([code, dark], _, cleanup) => {
      let stale = false;
      const frame = requestAnimationFrame(async () => {
        try {
          const result = await render('gallery-preview', code, {
            ...buildExampleConfig(code, dark),
            securityLevel: 'strict',
            htmlLabels: false,
          });
          if (stale) return;
          svg.value = result.svg;
          error.value = false;
          await nextTick();
          if (!stale) resize(manual ? scale.value : undefined);
        } catch {
          if (!stale) error.value = true;
        }
      });
      cleanup(() => {
        stale = true;
        cancelAnimationFrame(frame);
      });
    },
    { immediate: true }
  );
});

// Keep the diagram point under the pointer fixed while the scroll area changes size.
function resize(requested?: number, wheel?: WheelEvent) {
  const view = viewport.value;
  const diagram = canvas.value?.querySelector('svg');
  const box = diagram?.viewBox.baseVal;
  if (!view?.clientWidth || !diagram || !box?.width || !box.height) return;
  const before = diagram.getBoundingClientRect();
  const bounds = view.getBoundingClientRect();
  const x = wheel ? wheel.clientX - bounds.left : bounds.width / 2;
  const y = wheel ? wheel.clientY - bounds.top : bounds.height / 2 + 20;
  const fit = Math.max(
    0.01,
    Math.min((bounds.width - 40) / box.width, (bounds.height - 80) / box.height, 2)
  );
  manual = requested !== undefined;
  scale.value =
    requested === undefined ? fit : Math.min(6, Math.max(Math.min(0.2, fit), requested));
  diagram.style.width = box.width * scale.value + 'px';
  diagram.style.height = box.height * scale.value + 'px';
  const after = diagram.getBoundingClientRect();
  const fx = manual && before.width ? (bounds.left + x - before.left) / before.width : 0.5;
  const fy = manual && before.height ? (bounds.top + y - before.top) / before.height : 0.5;
  view.scrollLeft += after.left - bounds.left + after.width * fx - x;
  view.scrollTop += after.top - bounds.top + after.height * fy - y;
  pannable.value =
    view.scrollWidth > view.clientWidth + 1 || view.scrollHeight > view.clientHeight + 1;
}

// Scrollbars must not trigger a fit when zooming in.
useResizeObserver(viewport, () => resize(), { box: 'border-box' });

function wheelZoom(event: WheelEvent) {
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
  if (delta) resize(scale.value * Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.003), event);
}
function startPan(event: PointerEvent) {
  const view = viewport.value;
  if (!view || !pannable.value || event.button !== 0 || event.pointerType === 'touch') return;
  view.setPointerCapture(event.pointerId);
  drag = { x: event.clientX + view.scrollLeft, y: event.clientY + view.scrollTop };
}
function move(event: PointerEvent) {
  if (!drag || !viewport.value) return;
  viewport.value.scrollLeft = drag.x - event.clientX;
  viewport.value.scrollTop = drag.y - event.clientY;
}
</script>

<template>
  <div class="preview">
    <div class="zoom" role="group" aria-label="Diagram controls">
      <button aria-label="Zoom out" @click="resize(scale / 1.3)">−</button>
      <output>{{ Math.round(scale * 100) }}%</output>
      <button aria-label="Zoom in" @click="resize(scale * 1.3)">+</button>
      <button class="fit" @click="resize()">Fit</button>
      <button
        class="expand"
        :aria-label="expanded ? 'Show code' : 'Expand diagram'"
        :title="expanded ? 'Show code' : 'Expand diagram'"
        @click="expanded = !expanded"
      >
        <span
          class="mdi"
          :class="expanded ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'"
          aria-hidden="true"
        ></span>
      </button>
    </div>
    <div
      ref="viewport"
      class="viewport"
      :class="{ pannable }"
      tabindex="0"
      role="region"
      aria-label="Diagram preview"
      @wheel.prevent="wheelZoom"
      @dblclick="resize()"
      @pointerdown="startPan"
      @pointermove="move"
      @lostpointercapture="drag = undefined"
    >
      <div v-if="svg" ref="canvas" class="canvas" v-html="svg"></div>
      <span v-else-if="!error" class="pending">Rendering preview…</span>
    </div>
    <span v-if="error" role="status" class="warning"
      >Check the diagram syntax. {{ svg ? 'Showing the last valid preview.' : '' }}</span
    >
  </div>
</template>

<style scoped>
.preview {
  position: relative;
  min-width: 0;
  min-height: 0;
}
.viewport {
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  background: radial-gradient(var(--vp-c-divider) 1px, transparent 1px) 0 0/16px 16px var(--vp-c-bg);
}
.canvas {
  display: flex;
  align-items: center;
  justify-content: center;
  width: max-content;
  min-width: 100%;
  min-height: 100%;
  padding: 56px 16px 16px;
  user-select: none;
}
.canvas :deep(> svg) {
  flex: none;
  max-width: none !important;
  pointer-events: none;
}
.pannable {
  cursor: grab;
}
.pannable:active {
  cursor: grabbing;
}
.zoom {
  display: flex;
  align-items: center;
  gap: 1px;
  position: absolute;
  z-index: 1;
  top: 12px;
  right: 14px;
  padding: 2px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  box-shadow: 0 2px 7px #15162910;
}
.zoom button {
  display: grid;
  place-items: center;
  height: 30px;
  min-width: 32px;
  border-radius: 6px;
  font-size: 20px;
  line-height: 1;
  color: var(--vp-c-text-2);
}
.zoom button:hover {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
}
.zoom output {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  min-width: 42px;
  text-align: center;
}
.zoom .fit {
  border-left: 1px solid var(--vp-c-divider);
  border-radius: 0 6px 6px 0;
  margin-left: 4px;
  padding-inline: 10px;
  font-size: 13px;
}
.warning,
.pending {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 13px;
}
.pending {
  top: 48%;
}
.warning {
  bottom: 12px;
  padding: 6px 12px;
  border-radius: 8px;
  color: var(--vp-c-danger-1);
  background: var(--vp-c-bg);
  width: max-content;
  max-width: 95%;
}
@media (max-width: 679px) {
  .zoom .expand {
    display: none;
  }
  .zoom {
    top: 10px;
    right: 8px;
  }
  .zoom button {
    min-width: 26px;
  }
  .zoom output {
    min-width: 36px;
  }
  .zoom .fit {
    padding-inline: 7px;
  }
}
</style>
