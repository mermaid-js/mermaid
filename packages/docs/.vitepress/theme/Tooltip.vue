<template>
  <div
    ref="floating"
    class="mermaid-chart-tooltip"
    :class="{ showing: isVisible, hiding: !isVisible }"
    :style="floatingStyles"
  >
    <span class="mdi mdi-open-in-new"></span>
    Opens in mermaid.ai
  </div>
</template>

<script setup lang="ts">
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import { useEventListener } from '@vueuse/core';
import { ref } from 'vue';

const isVisible = ref(false);
const currentTarget = ref<HTMLElement | null>(null);
const floating = ref<HTMLElement | null>(null);

const { floatingStyles } = useFloating(currentTarget, floating, {
  placement: 'bottom',
  strategy: 'fixed',
  whileElementsMounted: autoUpdate,
  middleware: [offset(8), flip(), shift({ padding: 8 })],
});

const handleMouseOver = (e: MouseEvent) => {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.matches('a[href*="mermaid.ai"]') || target.matches('button[onclick*="mermaid.ai"]')) &&
    !target.matches('.no-tooltip') &&
    !target.matches('.VPSocialLink')
  ) {
    currentTarget.value = target;
    isVisible.value = true;
  }
};

const handleMouseOut = (e: MouseEvent) => {
  if (!currentTarget.value?.contains(e.relatedTarget as Node | null)) {
    isVisible.value = false;
  }
};

useEventListener(
  () => (typeof document !== 'undefined' ? document : null),
  'mouseover',
  handleMouseOver
);
useEventListener(
  () => (typeof document !== 'undefined' ? document : null),
  'mouseout',
  handleMouseOut
);
</script>

<style>
.mermaid-chart-tooltip {
  background: black;
  color: white;
  padding: 0.25rem 0.5rem;
  border-radius: 0.5rem;
  font-size: 0.75rem;
  font-weight: 400;
  pointer-events: none;
  z-index: 1000;
  text-align: center;
  opacity: 0;
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.mermaid-chart-tooltip.showing {
  animation: tooltipFadeIn 0.25s ease 0.4s forwards;
}

.mermaid-chart-tooltip.hiding {
  animation: tooltipFadeOut 0.2s ease forwards;
}

@keyframes tooltipFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes tooltipFadeOut {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
</style>
