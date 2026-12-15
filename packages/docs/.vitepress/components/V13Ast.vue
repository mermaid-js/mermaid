<script setup lang="ts">
import { watchDebounced } from '@vueuse/core';
import { useData } from 'vitepress';
import { computed, onMounted, ref, watch } from 'vue';
import { astFamily, astIdsAt, astRangeOf, astRows, drawnIds, type AstTree } from '../astDemo.js';
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Pane from './V13Pane.vue';
import V13Source from './V13Source.vue';

/**
 * The AST: v13's tree of the source, its ranges, and the `data-ast` ids on the SVG. Clicking a
 * shape, moving the cursor or picking a row of the tree selects the same node in all three.
 */

const props = defineProps<{ data: SiteData }>();

const { isDark } = useData();

const SAMPLES = [
  {
    label: 'Flowchart',
    source: `flowchart TD
  A[Write docs] -->|ship| B(Readers)
  A --> C{Happy?}
  C -->|yes| D[Celebrate]
  C -->|no| A
`,
  },
  {
    label: 'Sequence',
    source: `sequenceDiagram
  Alice->>Bob: Is the order paid?
  Bob-->>Alice: Yes
  Alice->>Carol: Ship it
`,
  },
  {
    label: 'Class',
    source: `classDiagram
  Animal <|-- Duck
  Animal <|-- Fish
  Animal : +int age
  Duck : +swim()
`,
  },
];

const sample = ref(0);
const source = ref(SAMPLES[0]!.source);
const pane = ref<InstanceType<typeof V13Pane>>();
const tree = ref<AstTree>();
// The text `tree` was parsed from: its ranges point into this text only.
const treeSource = ref('');
const selected = ref<string | null>(null);
const failed = ref('');

const inSync = computed(() => tree.value !== undefined && treeSource.value === source.value);
const rows = computed(() => astRows(tree.value, treeSource.value));
const range = computed(() =>
  selected.value && inSync.value ? astRangeOf(tree.value, selected.value) : null
);
const family = computed(() =>
  selected.value && inSync.value
    ? astFamily(tree.value, selected.value)
    : { ancestors: [], descendants: [] }
);
// The statement around the selection, marked lightly in the source.
const context = computed(() => {
  const parent = family.value.ancestors.at(-1);
  return parent ? astRangeOf(tree.value, parent) : null;
});
const related = computed(
  () => new Set([...family.value.ancestors, ...family.value.descendants])
);

/**
 * Marks the first of `ids` that is drawn, or every one with `all`, and resolves with the first,
 * or `null`.
 */
const mark = async (ids: readonly string[], all = false): Promise<string | null> => {
  const reply = await pane.value
    ?.request('highlight', { ids: drawnIds(ids), all })
    .catch(() => undefined);
  return reply?.id ?? null;
};

/** Marks `id` in the diagram, or, for a node that is not drawn itself, everything below it. */
const markFamily = (id: string) => {
  const { descendants } = astFamily(tree.value, id);
  return descendants.length ? mark([id, ...descendants], true) : mark([id]);
};

let run = 0;

const render = async () => {
  const mine = ++run;
  const text = source.value;
  try {
    await pane.value?.request('render', { source: text });
    const reply = await pane.value?.request('ast', { source: text });
    if (mine !== run) return;
    tree.value = reply?.ast;
    treeSource.value = text;
    failed.value = '';
    if (selected.value && !astRangeOf(tree.value, selected.value)) {
      selected.value = null;
    }
    await (selected.value ? markFamily(selected.value) : mark([]));
  } catch (error) {
    if (mine !== run) return;
    tree.value = undefined;
    treeSource.value = text;
    failed.value = (error as { message: string }).message;
  }
};

// Bumped by every selection, so a cursor reply that a newer selection overtook is dropped.
let picks = 0;

const select = (id: string) => {
  picks++;
  selected.value = id;
  void markFamily(id);
};

const onCursor = async (offset: number) => {
  if (!inSync.value) return;
  const mine = ++picks;
  const parsed = tree.value;
  const ids = astIdsAt(parsed, offset);
  const drawn = await mark(ids);
  if (mine !== picks || tree.value !== parsed) return;
  // The innermost node that is drawn (a repeated mention stays itself), else the innermost.
  selected.value = drawn
    ? (ids.find((id) => drawnIds([id]).includes(drawn)) ?? drawn)
    : (ids[0] ?? null);
};

const choose = (index: number) => {
  picks++;
  sample.value = index;
  selected.value = null;
  source.value = SAMPLES[index]!.source;
};

watchDebounced(source, render, { debounce: 300 });

// The docs theme flips its CSS variables on the same tick; read them after it has.
watch(isDark, () => requestAnimationFrame(() => void render()));

onMounted(render);
</script>

<template>
  <section id="ast" class="v13-section">
    <h2 class="v13-h2">Every shape knows <em>where it came from</em></h2>
    <p class="v13-lead">
      v13 parses each diagram into a tree whose nodes point back into your text, and writes each
      node's id on the SVG as <code>data-ast</code>. Point at a shape or a row of the tree, or
      move the cursor in the source. The other two follow.
    </p>

    <div class="v13-chips" role="group" aria-label="Sample">
      <button
        v-for="(item, index) in SAMPLES"
        :key="item.label"
        type="button"
        class="v13-chip"
        :class="{ 'v13-chip-on': index === sample }"
        :aria-pressed="index === sample"
        @click="choose(index)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="v13-grid v13-grid-3">
      <V13Source
        id="v13-ast-source"
        v-model="source"
        :rows="7"
        numbered
        :highlight-range="range"
        :context-range="context"
        @cursor="onCursor"
      />

      <div class="v13-col">
        <span class="v13-label">Mermaid {{ props.data.versions.v13 }}</span>
        <V13Pane ref="pane" side="v13" :version="props.data.versions.v13" @pick="select" />
      </div>

      <div class="v13-col">
        <span class="v13-label">AST</span>
        <ol v-if="rows.length" class="v13-output v13-ast-tree" aria-label="AST">
          <li v-for="row in rows" :key="row.id">
            <button
              type="button"
              class="v13-ast-row"
              :class="{ 'v13-ast-on': row.id === selected, 'v13-ast-related': related.has(row.id) }"
              :aria-pressed="row.id === selected"
              :title="row.text"
              :style="{ paddingInlineStart: `${row.depth * 16 + 8}px` }"
              @click="select(row.id)"
              @mouseenter="select(row.id)"
            >
              <span class="v13-ast-type">{{ row.type }}</span>
              <code class="v13-ast-id">{{ row.id }}</code>
              <span class="v13-ast-range">{{ row.start }}–{{ row.end }}</span>
            </button>
          </li>
        </ol>
        <p v-else class="v13-output v13-output-empty">{{ failed || 'Loading…' }}</p>
      </div>
    </div>

    <p class="v13-note">
      <code>mermaid.prepare(text)</code> returns this tree as <code>parse.ast</code>, and
      <code>@mermaid-js/language-service</code> maps offsets and ids both ways.
      The AST is internal and experimental, and can change in any release without a major version
      bump.
      <a :href="withSiteBase('/config/editors#map-the-diagram-to-its-source-ast')"
        >Map the diagram to its source →</a
      >
    </p>
  </section>
</template>

<style scoped>
.v13-ast-tree {
  flex: 1;
  max-height: 360px;
  overflow-y: auto;
  padding: 6px 0;
  list-style: none;
  white-space: normal;
}

.v13-ast-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  width: 100%;
  padding-block: 3px;
  padding-inline-end: 8px;
  border: none;
  background: none;
  font: inherit;
  text-align: start;
  color: inherit;
  cursor: pointer;
}

.v13-ast-row:hover {
  background: color-mix(in srgb, var(--vp-c-text-1) 6%, transparent);
}

.v13-ast-row:focus-visible {
  outline: 2px solid var(--v13-accent);
  outline-offset: -2px;
}

.v13-ast-related {
  background: rgba(224, 9, 95, 0.06);
}

.v13-ast-on,
.v13-ast-on:hover {
  background: rgba(224, 9, 95, 0.14);
}

.v13-ast-type {
  min-width: 4.5em;
  color: var(--vp-c-text-2);
}

.v13-ast-id {
  color: var(--v13-accent);
  overflow-wrap: anywhere;
}

.v13-ast-range {
  margin-inline-start: auto;
  color: var(--vp-c-text-3);
  white-space: nowrap;
}
</style>
