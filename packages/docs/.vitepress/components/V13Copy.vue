<script setup lang="ts">
import { useClipboard } from '@vueuse/core';
import { computed } from 'vue';
import IconMdiCheck from '~icons/mdi/check';
import IconMdiContentCopy from '~icons/mdi/content-copy';

const props = defineProps<{ text: string; label: string }>();
const { copy: copyText, copied, isSupported } = useClipboard({ copiedDuring: 1800, legacy: true });
const status = computed(() => (copied.value ? 'Copied' : !isSupported.value ? 'Copy unavailable' : ''));
</script>

<template>
  <button
    type="button"
    class="copy"
    :disabled="!text || !isSupported"
    :aria-label="status || label"
    @click="copyText(props.text)"
  >
    <IconMdiCheck v-if="copied" width="15" height="15" aria-hidden="true" />
    <IconMdiContentCopy v-else width="15" height="15" aria-hidden="true" />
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
