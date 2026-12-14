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
      <h5 v-else>Code:</h5>
      <div class="language-mermaid">
        <button class="copy"></button>
        <span class="lang">mermaid</span>
        <MermaidCodeEditor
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
          @keydown.enter.prevent="activateEditor"
        ><code class="editable-code" v-html="highlightedHtml"></code></pre>
      </div>
      <p v-if="renderFailed" class="mmd-example-error" role="status">
        Check the diagram syntax. {{ svg ? 'Showing the last valid preview.' : '' }}
      </p>
    </component>
  </div>
</template>

<script setup>
import { useIntersectionObserver } from '@vueuse/core';
import { useData } from 'vitepress';
import { nextTick, ref, watch } from 'vue';
import MermaidCodeEditor, { preloadCodeMirror } from '../components/MermaidCodeEditor.vue';
import { render } from './mermaid';
import { buildExampleConfig } from './exampleConfig';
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
const isEditing = ref(false);
const editorReady = ref(false);
const clickCoords = ref(null);
const renderFailed = ref(false);
const diagram = ref(null);

const warmEditor = () => {
  void preloadCodeMirror();
};

const activateEditor = () => {
  isEditing.value = true;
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
        void highlightMermaidHtml(code.value).then((html) => {
          highlightedHtml.value = html;
        });
      }
    }
  },
  { rootMargin: '1000px 0px' }
);

watch(code, (_, __, onCleanup) => {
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
    return;
  }
  if (request !== latestRender || source !== code.value) return;
  renderFailed.value = false;
  const salt = Math.random().toString(36).substring(7);
  svg.value = `${result.svg} <span style="display: none">${salt}</span>`;
  await nextTick();
  if (diagram.value) {
    result.bindFunctions?.(diagram.value);
  }
};
</script>

<style>
.mermaid-diagram.pending {
  min-height: 150px;
}

.editable-code:focus {
  outline: none; /* Removes the default focus indicator */
}

.mmd-example .mmd-example-error {
  margin: 0;
  padding: 8px 24px;
  color: var(--vp-c-danger-1);
  font-size: 0.875rem;
}
</style>
