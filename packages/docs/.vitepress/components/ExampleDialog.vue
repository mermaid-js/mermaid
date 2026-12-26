<script setup lang="ts">
import { useClipboard, useMediaQuery } from '@vueuse/core';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import MermaidCodeEditor from './MermaidCodeEditor.vue';
import ExamplePreview from './ExamplePreview.vue';
import { liveEditorUrl, type GalleryExample } from './exampleGallery.js';

const props = defineProps<{ example: GalleryExample; initialCode: string }>();
const emit = defineEmits<{ close: []; change: [value: string] }>();
const dialog = ref<HTMLDialogElement>();
const code = ref(props.initialCode);
const url = computed(() => liveEditorUrl(code.value));
const mobile = useMediaQuery('(max-width:679px)');
const expanded = ref(false);
const showCode = ref(false);
const ready = ref(false);
const { copy: copyToClipboard, copied } = useClipboard({ legacy: true });
const copiedCode = ref<string>();
const failed = ref(false);
const status = computed(() =>
  failed.value ? 'Copy failed' : copied.value && copiedCode.value === code.value ? 'Copied' : ''
);
let timer: ReturnType<typeof setTimeout>;

function change(value: string) {
  code.value = value;
  failed.value = false;
  copiedCode.value = undefined;
  emit('change', value);
}

async function copy() {
  const text = code.value;
  clearTimeout(timer);
  failed.value = false;
  try {
    await copyToClipboard(text);
    copiedCode.value = text;
  } catch {
    failed.value = true;
    timer = setTimeout(() => (failed.value = false), 1500);
  }
}

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => {
  clearTimeout(timer);
  dialog.value?.close();
});
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-labelledby="example-title"
      @close="emit('close')"
      @click.self="dialog?.close()"
    >
      <header>
        <div>
          <small>{{ example.group }}</small>
          <h2 id="example-title">{{ example.title }}</h2>
        </div>
        <a :href="url" target="_blank" rel="noopener noreferrer" class="live"
          >Open in Live Editor <span class="mdi mdi-arrow-top-right" aria-hidden="true"></span
        ></a>
        <button class="dismiss" aria-label="Close" @click="dialog?.close()">×</button>
      </header>
      <div class="workspace">
        <div v-if="mobile" class="switches">
          <button :aria-pressed="showCode" @click="showCode = true">Code</button>
          <button :aria-pressed="!showCode" @click="showCode = false">Diagram</button>
        </div>
        <div v-show="mobile ? showCode : !expanded" class="source">
          <button
            class="copy-code"
            :aria-label="status || 'Copy code'"
            :title="status || 'Copy code'"
            @click="copy"
          >
            <span
              class="mdi"
              :class="status === 'Copied' ? 'mdi-check' : 'mdi-content-copy'"
              aria-hidden="true"
            ></span>
            <span aria-live="polite">{{ status || 'Copy code' }}</span>
          </button>
          <span v-if="!ready" class="loading">Loading editor…</span>
          <MermaidCodeEditor
            :model-value="code"
            :auto-focus="!mobile"
            line-numbers
            @update:model-value="change"
            @ready="ready = true"
          />
        </div>
        <ExamplePreview v-show="!mobile || !showCode" v-model:expanded="expanded" :code="code" />
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
:global(html:has(dialog[aria-labelledby='example-title'][open])) {
  overflow: hidden;
}
dialog[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  margin: auto;
  padding: 0;
  width: min(1480px, 95vw);
  height: min(960px, 91dvh);
  max-width: none;
  max-height: none;
  overflow: hidden;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  border-radius: 16px;
  box-shadow: 0 14px 80px #0003;
  font: 14px/1.5 var(--vp-font-family-base);
}
dialog::backdrop {
  background: #10101c70;
  backdrop-filter: blur(4px);
}
header,
.live,
.copy-code,
.switches {
  display: flex;
  align-items: center;
}
header {
  padding: 16px 21px;
  gap: 12px;
  border-bottom: 1px solid var(--vp-c-divider);
}
header div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
small {
  font-size: 12px;
  color: var(--vp-c-brand-1);
  font-weight: 500;
}
h2 {
  font-size: 20px;
  line-height: 1.3;
  letter-spacing: -0.025em;
  font-weight: 660;
}
.live {
  gap: 6px;
  white-space: nowrap;
  background: #c80d54;
  color: white;
  font-size: 13px;
  font-weight: 600;
  padding: 7px 13px;
  border-radius: 8px;
}
.live:hover {
  background: #a50c46;
}
.dismiss {
  border-radius: 8px;
  width: 32px;
  height: 32px;
  font-size: 22px;
  background: var(--vp-c-bg-soft);
}
.workspace {
  position: relative;
  display: flex;
  min-height: 0;
}
.workspace :deep(.preview) {
  flex: 1 1 0px;
}
.source {
  flex: none;
  width: max(285px, 38%);
  min-width: 0;
  position: relative;
  border-right: 1px solid var(--vp-c-divider);
}
.source :deep(.mmd-cm-host),
.source :deep(.cm-editor) {
  height: 100%;
}
.source :deep(.cm-scroller) {
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.source :deep(.cm-gutters) {
  background: var(--vp-c-bg);
  border-right: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
  font-size: 12px;
}
.source :deep(.cm-content) {
  padding: 18px 12px;
}
.source :deep(.cm-gutterElement) {
  line-height: 24px;
}
.loading {
  position: absolute;
  left: 18px;
  top: 20px;
  color: var(--vp-c-text-2);
}
.copy-code,
.switches {
  position: absolute;
  z-index: 3;
  top: 12px;
  right: 14px;
  gap: 6px;
  box-shadow: 0 2px 7px #15162910;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  padding: 0 11px;
  height: 34px;
  font-size: 12px;
  font-weight: 500;
}
.copy-code .mdi {
  font-size: 14px;
}
.copy-code:hover,
.dismiss:hover {
  color: var(--vp-c-brand-1);
}
@media (max-width: 679px) {
  dialog[open] {
    width: 100vw;
    height: 100dvh;
    border: 0;
    border-radius: 0;
  }
  header {
    padding: 10px 12px;
    gap: 7px;
  }
  h2 {
    font-size: 14px;
  }
  .live {
    padding: 6px 8px;
    font-size: 11px;
    gap: 3px;
  }
  .dismiss {
    width: 28px;
  }
  .switches {
    left: 8px;
    top: 10px;
    right: auto;
    gap: 1px;
    padding: 2px;
    height: 36px;
  }
  .switches button {
    height: 30px;
    padding-inline: 7px;
    border-radius: 6px;
  }
  .switches [aria-pressed='true'] {
    background: var(--vp-c-bg-soft);
    color: var(--vp-c-brand-1);
  }
  .source {
    width: 100%;
    margin-top: 48px;
    border: 0;
  }
  .copy-code {
    width: 34px;
    justify-content: center;
    gap: 0;
    right: 12px;
    font-size: 0;
  }
}
</style>
