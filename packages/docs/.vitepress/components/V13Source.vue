<script setup lang="ts">
import MermaidCodeEditor from './MermaidCodeEditor.vue';

/**
 * Editable diagram source powered by CodeMirror 6 (`MermaidCodeEditor`).
 * `highlightLine` (1-based) decorates the line where the parser reported an error.
 */
const props = withDefaults(
  defineProps<{
    id: string;
    label?: string;
    highlightLine?: number;
    /** A span of the source to mark, as UTF-16 offsets. */
    highlightRange?: { from: number; to: number } | null;
    /** A lighter span around `highlightRange`. */
    contextRange?: { from: number; to: number } | null;
    rows?: number;
    numbered?: boolean;
    /** The box is dark in both site themes, and so is the highlighting. */
    dark?: boolean;
  }>(),
  { label: 'Source', highlightLine: undefined, highlightRange: null, contextRange: null, rows: 10 }
);

const model = defineModel<string>({ required: true });
const emit = defineEmits<{ cursor: [offset: number] }>();
</script>

<template>
  <div class="v13-source-field">
    <label v-if="props.label" class="v13-label" :for="props.id">{{ props.label }}</label>
    <div
      class="v13-source-box"
      :class="{ 'v13-source-dark': props.dark, 'mmd-tok-dark': props.dark }"
      :style="{ minHeight: `${Math.max(4, props.rows) * 1.5 + 1.5}rem` }"
    >
      <MermaidCodeEditor
        :id="props.id"
        v-model="model"
        variant="v13"
        :line-numbers="props.numbered"
        :highlight-line="props.highlightLine"
        :highlight-range="props.highlightRange"
        :context-range="props.contextRange"
        @cursor="emit('cursor', $event)"
      />
    </div>
    <slot></slot>
  </div>
</template>

<style scoped>
.v13-source-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.v13-source-box {
  position: relative;
  flex: 1;
  display: flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  overflow: hidden;
}

.v13-source-dark {
  background: #1c1d26;
  color: #f1eff9;
  border-color: transparent;
}

.v13-source-box:focus-within {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}
</style>
