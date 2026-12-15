<template>
  <div class="mmd-example" :class="{ 'has-code': props.showCode && !props.collapsed }">
    <div class="mmd-example-stage">
      <div ref="diagram" class="mermaid-diagram" :class="{ pending: !svg }" v-html="svg"></div>
    </div>
    <component
      :is="props.collapsed ? 'details' : 'div'"
      v-if="props.showCode"
      class="mmd-example-code"
    >
      <summary v-if="props.collapsed">Code</summary>
      <div class="language-mermaid">
        <MermaidCodeEditor
          ref="editor"
          v-if="isEditing"
          v-show="editorReady"
          v-model="code"
          auto-focus
          variant="inline"
          :initial-click-coords="clickCoords"
          @ready="editorReady = true"
        />
        <pre
          v-if="!editorReady"
          class="mmd-static-code"
          tabindex="0"
          title="Click to edit, or drag to select"
          @mouseenter="warmEditor"
          @click="handleStaticClick"
          @keydown.enter.prevent="isEditing = true"
        ><code class="editable-code" v-html="highlightedHtml"></code></pre>
        <div class="mmd-code-actions">
          <span v-if="code === initialCode" class="mmd-edit-hint">Try editing the code</span>
          <button v-else type="button" @click="restoreCode">
            <span class="mdi mdi-restore" aria-hidden="true"></span>
            Restore code
          </button>
          <button
            class="mmd-copy-code"
            type="button"
            :aria-label="copyLabel"
            :title="copyLabel"
            @click="copyCode"
          >
            <span class="mdi" :class="copyIcon" aria-hidden="true"></span>
          </button>
        </div>
      </div>
      <p v-if="renderFailed" class="mmd-example-error" role="status">
        Check the diagram syntax. {{ svg ? 'Showing the last valid preview.' : '' }}
      </p>
    </component>
  </div>
</template>

<script setup>
import { useClipboard, useIntersectionObserver } from '@vueuse/core';
import { useData } from 'vitepress';
import { computed, nextTick, ref, watch } from 'vue';
import MermaidCodeEditor, { preloadCodeMirror } from '../components/MermaidCodeEditor.vue';
import { render } from './mermaid';
import { buildExampleConfig } from './exampleConfig';
import { enableFoldKeys, focusedFold, focusFold } from './foldKeyboard';
import { highlightMermaidHtml, highlightMermaidSync } from './mermaidHighlight';
import '@fontsource/open-sans/400.css';
import '@fontsource/open-sans/400-italic.css';
import '@fontsource-variable/recursive/index.css';

const props = defineProps({
  graph: {
    type: String,
    required: true,
  },
  id: {
    type: String,
    required: true,
  },
  showCode: {
    type: Boolean,
    default: true,
  },
  collapsed: {
    type: Boolean,
    default: false,
  },
});

const { isDark } = useData();
const svg = ref('');
const initialCode = decodeURIComponent(props.graph).replace(/\n$/, '');
const code = ref(initialCode);
const highlightedHtml = ref(highlightMermaidSync(initialCode));
const editor = ref(null);
const isEditing = ref(false);
const editorReady = ref(false);
const clickCoords = ref(null);
const renderFailed = ref(false);
const diagram = ref(null);

const warmEditor = () => {
  void preloadCodeMirror();
};

const { copy, copied } = useClipboard({ legacy: true });
const copyFailed = ref(false);
const copyLabel = computed(() =>
  copyFailed.value ? 'Copy failed' : copied.value ? 'Copied' : 'Copy code'
);
const copyIcon = computed(() =>
  copyFailed.value ? 'mdi-alert-circle-outline' : copied.value ? 'mdi-check' : 'mdi-content-copy'
);
const copyCode = async () => {
  copyFailed.value = false;
  try {
    await copy(code.value);
  } catch {
    copyFailed.value = true;
  }
};

const restoreCode = () => {
  code.value = initialCode;
  editor.value?.focus();
};

const handleStaticClick = (event) => {
  const sel = window.getSelection();
  if (sel && sel.toString().length > 0) {
    return;
  }
  clickCoords.value = { x: event.clientX, y: event.clientY };
  isEditing.value = true;
};

watch(isDark, () => {
  if (svg.value) {
    void renderChart();
  }
});

const { stop: stopObserver } = useIntersectionObserver(
  diagram,
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      stopObserver();
      void renderFirstTime();
      if (props.showCode) {
        // Without the highlighter the code block stays as plain text.
        void highlightMermaidHtml(code.value).then(
          (html) => {
            highlightedHtml.value = html;
          },
          () => undefined
        );
      }
    }
  },
  { rootMargin: '1000px 0px' }
);

// The text a fold toggle wrote and is drawing itself: the watcher below must not draw it
// a second time.
let foldSource;

watch(code, (next, __, onCleanup) => {
  copyFailed.value = false;
  if (!editorReady.value) {
    // The static code block is still shown (a fold changed the text): keep it in step.
    void highlightMermaidHtml(next).then(
      (html) => {
        if (code.value === next) highlightedHtml.value = html;
      },
      () => undefined
    );
  }
  if (next === foldSource) {
    foldSource = undefined;
    return;
  }
  foldSource = undefined;
  const frame = requestAnimationFrame(() => void renderChart());
  onCleanup(() => cancelAnimationFrame(frame));
});

const renderFirstTime = async () => {
  await renderChart();

  //refresh images on first render
  const hasImages = /<img([\w\W]+?)>/.exec(code.value)?.length > 0;
  if (hasImages)
    setTimeout(() => {
      let imgElements = document.getElementsByTagName('img');
      let imgs = Array.from(imgElements);
      if (imgs.length) {
        Promise.all(
          imgs
            .filter((img) => !img.complete)
            .map(
              (img) =>
                new Promise((resolve) => {
                  img.onload = img.onerror = resolve;
                })
            )
        ).then(() => {
          renderChart();
        });
      }
    }, 100);
};

let latestRender = 0;
const renderChart = async () => {
  const request = ++latestRender;
  const source = code.value;
  const config = buildExampleConfig(source, isDark.value);
  if (source !== initialCode) {
    // Treat edits like the gallery's live preview, including pasted diagram source.
    config.securityLevel = 'strict';
    config.htmlLabels = false;
  }
  let result;
  try {
    result = await render(props.id, source, config);
  } catch {
    if (request === latestRender && source === code.value) renderFailed.value = true;
    return false;
  }
  if (request !== latestRender || source !== code.value) return false;
  renderFailed.value = false;
  const salt = Math.random().toString(36).substring(7);
  svg.value = `${result.svg} <span style="display: none">${salt}</span>`;
  await nextTick();
  // A newer render may have started while the page updated: it binds its own drawing.
  if (request !== latestRender) return false;
  if (diagram.value) {
    // The mount context is what lets the fold toggle of a JSON or YAML diagram work: it
    // writes the fold into the text and asks for a new drawing (#9309).
    result.bindFunctions?.(diagram.value, { source, rerender: redrawFolded });
    enableFoldKeys(diagram.value);
  }
  return true;
};

const redrawFolded = async (text) => {
  const focused = diagram.value
    ? focusedFold(diagram.value, document.activeElement)
    : undefined;
  foldSource = text;
  code.value = text;
  const drawn = await renderChart();
  // Only when this drawing is the one on the page, and the reader has not moved the focus
  // elsewhere meanwhile: the toggle that was replaced leaves the focus on the body.
  const lost = document.activeElement === null || document.activeElement === document.body;
  if (drawn && lost && focused !== undefined && diagram.value) {
    focusFold(diagram.value, focused);
  }
};
</script>

<style>
.mermaid-diagram.pending {
  min-height: 150px;
}

.mermaid-diagram [role='button']:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.editable-code:focus {
  outline: none; /* Removes the default focus indicator */
}

.mmd-code-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 32px;
  padding: 0 12px 6px;
}

.mmd-copy-code {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
}

.mmd-code-actions button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 6px;
  padding: 0 8px;
  min-height: 32px;
  font: 500 13px/1.4 var(--vp-font-family-base);
  color: var(--vp-c-text-2);
}

.mmd-edit-hint {
  padding-right: 8px;
  font: 400 12px/1.4 var(--vp-font-family-base);
  color: var(--vp-c-text-2);
}

.mmd-code-actions button:hover,
.mmd-code-actions button:focus-visible {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-brand-1);
}

.mmd-code-actions .mdi {
  font-size: 16px;
}

.mmd-example .mmd-example-error {
  margin: 0;
  padding: 8px 24px;
  color: var(--vp-c-danger-1);
  font-size: 0.875rem;
}
</style>
