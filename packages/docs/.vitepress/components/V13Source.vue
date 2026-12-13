<script setup lang="ts">
import { computed, ref } from 'vue';

/**
 * An editable diagram source. `highlightLine` (counted from 1) marks one line, for the place a
 * parser reported an error.
 */

const props = withDefaults(
  defineProps<{
    id: string;
    label?: string;
    highlightLine?: number;
    rows?: number;
    numbered?: boolean;
  }>(),
  { label: 'Source', highlightLine: undefined, rows: 10 }
);

const model = defineModel<string>({ required: true });

const backdrop = ref<HTMLElement>();

// One element per line, so the highlighted line can be painted behind the text.
const lines = computed(() => model.value.split('\n'));

const onScroll = (event: Event) => {
  const area = event.target as HTMLTextAreaElement;
  if (backdrop.value) {
    backdrop.value.scrollTop = area.scrollTop;
    backdrop.value.scrollLeft = area.scrollLeft;
  }
};
</script>

<template>
  <div class="v13-source-field">
    <label v-if="props.label" class="v13-label" :for="props.id">{{ props.label }}</label>
    <div class="v13-source-box" :class="{ numbered }">
      <div ref="backdrop" class="v13-source-backdrop" aria-hidden="true">
        <div
          v-for="(line, index) in lines"
          :key="index"
          :data-line="numbered ? index + 1 : undefined"
          class="v13-source-line"
          :class="{ 'v13-source-line-error': index + 1 === props.highlightLine }"
        >
          {{ line || ' ' }}
        </div>
      </div>
      <textarea
        :id="props.id"
        v-model="model"
        class="v13-source-area"
        :rows="props.rows"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        @scroll="onScroll"
      ></textarea>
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
  overflow: hidden;
}

.v13-source-box:focus-within {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}

.v13-source-backdrop,
.v13-source-area {
  box-sizing: border-box;
  margin: 0;
  padding: 12px;
  border: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  line-height: 1.5;
  white-space: pre;
  tab-size: 2;
}

.v13-source-backdrop {
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: transparent;
  pointer-events: none;
}

.v13-source-line {
  min-width: max-content;
}

.v13-source-line-error {
  background: var(--vp-c-danger-soft);
  box-shadow:
    -12px 0 0 var(--vp-c-danger-soft),
    12px 0 0 var(--vp-c-danger-soft);
}

.v13-source-area {
  position: relative;
  flex: 1;
  width: 100%;
  min-height: 100%;
  resize: vertical;
  overflow: auto;
  color: var(--vp-c-text-1);
  background: transparent;
  outline: none;
}

.numbered .v13-source-backdrop,
.numbered .v13-source-area {
  padding: 16px 12px 16px 46px;
  line-height: 1.7;
}

.numbered .v13-source-line::before {
  content: attr(data-line);
  display: inline-block;
  width: 32px;
  margin-left: -46px;
  margin-right: 14px;
  text-align: right;
  color: #898b9e;
  user-select: none;
}
</style>
