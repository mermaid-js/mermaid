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
          @run="renderChart"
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
        <div class="buttons-container">
          <span>{{ ctrlSymbol }} + Enter</span><span>|</span>
          <button @click="renderChart">Run ▶</button>
        </div>
      </div>
    </component>
  </div>
</template>

<script setup>
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import MermaidCodeEditor, { preloadCodeMirror } from '../components/MermaidCodeEditor.vue';
import { render } from './mermaid';
import { buildExampleConfig } from './exampleConfig';
import { watchColorScheme } from './colorScheme';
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

const svg = ref('');
const initialCode = decodeURIComponent(props.graph).replace(/\n$/, '');
const code = ref(initialCode);
const highlightedHtml = ref(highlightMermaidSync(initialCode));
const isEditing = ref(false);
const editorReady = ref(false);
const clickCoords = ref(null);
const ctrlSymbol = ref('Ctrl');
const diagram = ref(null);

let stopWatching = null;
let observer = null;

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

onMounted(async () => {
  if (navigator.platform.includes('Mac')) {
    ctrlSymbol.value = '⌘';
  }
  stopWatching = watchColorScheme(() => {
    if (svg.value) {
      void renderChart();
    }
  });

  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer?.disconnect();
        observer = null;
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
  observer.observe(diagram.value);
});

onUnmounted(() => {
  stopWatching?.();
  observer?.disconnect();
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

const renderChart = async () => {
  const hasDarkClass = document.documentElement.classList.contains('dark');
  const mermaidConfig = buildExampleConfig(code.value, hasDarkClass);
  const result = await render(props.id, code.value, mermaidConfig);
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

.buttons-container {
  position: absolute;
  bottom: 0;
  right: 0;
  z-index: 1;
  padding: 0.5rem;
  display: flex;
  gap: 0.5rem;
}

.buttons-container > span {
  cursor: default;
  opacity: 0.5;
  font-size: 0.8rem;
}

.buttons-container > button {
  color: #007bffbf;
  font-weight: bold;
  cursor: pointer;
}

.buttons-container > button:hover {
  color: #007bff;
}
</style>
