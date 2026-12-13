<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

const props = defineProps<{ text: string; label: string }>();
const status = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;

const copy = async () => {
  try {
    await navigator.clipboard.writeText(props.text);
    status.value = 'Copied';
  } catch {
    status.value = 'Copy failed';
  }
  clearTimeout(timer);
  timer = setTimeout(() => (status.value = ''), 1800);
};

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <button type="button" class="copy" :disabled="!text" :aria-label="status || label" @click="copy">
    <svg
      width="15"
      height="15"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      aria-hidden="true"
    >
      <rect x="6" y="6" width="10" height="10" rx="2" />
      <path d="M12 4V3a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v7a1 1 0 0 0 1 1h1" />
    </svg>
    <span aria-live="polite">{{ status || 'Copy' }}</span>
  </button>
</template>

<style scoped>
.copy {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  font: 500 0.8rem/1.5 var(--vp-font-family-base);
  padding: 3px 0;
}
.copy:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.copy:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
