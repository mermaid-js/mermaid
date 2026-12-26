<script setup lang="ts">
import { watchDebounced } from '@vueuse/core';
import { useData } from 'vitepress';
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import {
  astFamily,
  astIdAtCursor,
  astRangeOf,
  astRows,
  drawnIds,
  visibleRows,
  type AstTree,
} from '../astDemo.js';
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Pane, { type PaneError } from './V13Pane.vue';
import MermaidCodeEditor from './MermaidCodeEditor.vue';
import V13Copy from './V13Copy.vue';
import IconCode from '~icons/mdi/code-tags';
import IconCursor from '~icons/mdi/cursor-default-outline';
import IconRestore from '~icons/mdi/restore';
import IconDiagram from '~icons/mdi/vector-polyline';
import IconTree from '~icons/mdi/file-tree-outline';
import IconChevron from '~icons/mdi/chevron-right';
import IconInspect from '~icons/mdi/target';
import IconPin from '~icons/mdi/pin-outline';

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
  A[Open PR] --> B{Tests pass?}
  B -->|Yes| C[Merge]
  B -->|No| D[Revise]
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
const drafts = ref(SAMPLES.map((item) => item.source));
const source = computed({
  get: () => drafts.value[sample.value]!,
  set: (text: string) => {
    drafts.value[sample.value] = text;
  },
});
const pane = ref<InstanceType<typeof V13Pane>>();
const list = ref<HTMLOListElement>();
const editor = ref<InstanceType<typeof MermaidCodeEditor>>();
const mobileView = ref<'source' | 'tree'>('source');
const tree = shallowRef<AstTree>();
const drawn = shallowRef(new Set<string>());
const treeSource = ref('');
const selected = ref<string | null>(null);
const pinned = ref(false);
const folded = ref(new Set<string>());
const error = ref<PaneError>();
const inSync = computed(
  () => !error.value && tree.value !== undefined && treeSource.value === source.value
);
const rows = computed(() => astRows(tree.value, treeSource.value));
const visible = computed(() => visibleRows(rows.value, folded.value));
const current = computed(() =>
  inSync.value ? rows.value.find((row) => row.id === selected.value) : undefined
);
const range = computed(() =>
  current.value ? { from: current.value.start, to: current.value.end } : null
);
const family = computed(() =>
  current.value ? astFamily(tree.value, current.value.id) : { ancestors: [], descendants: [] }
);
const context = computed(() => {
  const parent = family.value.ancestors.at(-1);
  return parent ? astRangeOf(tree.value, parent) : null;
});
const related = computed(() => new Set([...family.value.ancestors, ...family.value.descendants]));
const svgId = computed(
  () => current.value && drawnIds([current.value.id]).find((id) => drawn.value.has(id))
);
const line = computed(() => source.value.slice(0, range.value?.from ?? 0).split('\n').length);

// Scroll only the tree. Hovering a shape must never move the page.
const reveal = async () => {
  for (const id of family.value.ancestors) folded.value.delete(id);
  await nextTick();
  const box = list.value;
  const row = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!box || !row) return;
  const top = row.offsetTop;
  const bottom = top + row.offsetHeight;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
};

const select = (id: string | null, fromTree = false) => {
  selected.value = id;
  if (!fromTree) void reveal();
  const ids = svgId.value ? [svgId.value] : drawnIds(family.value.descendants);
  void pane.value?.request('highlight', { ids, all: !svgId.value });
};

let cursor: number | undefined;
const pick = (id: string, clicked: boolean, fromTree = false) => {
  if (!inSync.value || (pinned.value && !clicked)) return;
  cursor = undefined;
  if (clicked) pinned.value = !pinned.value || selected.value !== id;
  select(id, fromTree);
};

const toggle = (id: string) => {
  if (folded.value.delete(id)) return;
  if (family.value.ancestors.includes(id)) {
    cursor = undefined;
    select(id, true);
  }
  folded.value.add(id);
};

const onCursor = (offset: number) => {
  cursor = offset;
  pinned.value = false;
  if (inSync.value && tree.value) select(astIdAtCursor(tree.value, offset, drawn.value));
};

let run = 0;
const render = async () => {
  const mine = ++run;
  const text = source.value;
  try {
    await pane.value?.request('render', { source: text });
    if (mine !== run) return;
    const reply = await pane.value?.request('ast', { source: text });
    if (mine !== run) return;
    tree.value = reply?.ast;
    treeSource.value = text;
    drawn.value = new Set(reply?.drawn);
    error.value = undefined;
    if (cursor !== undefined && tree.value) {
      onCursor(cursor);
    } else {
      // Start with a real source-to-shape mapping, skipping headers and undrawn groups.
      select(current.value?.id ?? rows.value.find((row) => drawn.value.has(row.id))?.id ?? null);
    }
  } catch (reason) {
    if (mine !== run) return;
    error.value = reason as PaneError;
  }
};

const choose = (index: number) => {
  sample.value = index;
  cursor = undefined;
  selected.value = null;
  pinned.value = false;
  folded.value.clear();
  if (list.value) list.value.scrollTop = 0;
};

const restore = () => {
  choose(sample.value);
  source.value = SAMPLES[sample.value]!.source;
};

watch([sample, source], () => {
  ++run;
  error.value = undefined;
  pinned.value = false;
});
watchDebounced([sample, source], render, { debounce: 250 });
watch(mobileView, () => {
  if (mobileView.value === 'tree') void reveal();
});
watch(
  [range, mobileView],
  ([span]) => {
    if (span && cursor === undefined) editor.value?.revealOffset(span.from);
  },
  { flush: 'post' }
);
watch(isDark, () => requestAnimationFrame(() => void render()));
onMounted(render);
</script>

<template>
  <section id="ast" class="v13-section" @keydown.esc="pinned = false">
    <h2 class="v13-h2">Every shape knows <em>where it came from</em></h2>
    <p class="v13-lead">
      Explore the abstract syntax tree (AST) behind a diagram. Edit the source or move your cursor
      through it to see which shapes and tree nodes match.
    </p>

    <div class="v13-chips" role="group" aria-label="Diagram example">
      <button
        v-for="(item, index) in SAMPLES"
        :key="item.label"
        type="button"
        class="v13-chip"
        :class="{ 'v13-chip-on': index === sample }"
        :aria-pressed="index === sample"
        @click="index !== sample && choose(index)"
      >
        {{ item.label }}
      </button>
      <span class="hint"><IconCursor aria-hidden="true" /> Hover to explore · Click to pin</span>
    </div>

    <div class="playground" :class="'show-' + mobileView">
      <div class="switcher" role="group" aria-label="Inspect diagram">
        <button
          type="button"
          :aria-pressed="mobileView === 'source'"
          @click="mobileView = 'source'"
        >
          Source
        </button>
        <button type="button" :aria-pressed="mobileView === 'tree'" @click="mobileView = 'tree'">
          Tree
        </button>
      </div>

      <div class="source panel">
        <div class="bar">
          <label for="v13-ast-source"><IconCode aria-hidden="true" />Source</label>
          <button
            type="button"
            class="action"
            :disabled="source === SAMPLES[sample]!.source"
            @click="restore"
          >
            <IconRestore aria-hidden="true" /> Restore
          </button>
          <V13Copy :text="source" label="Copy source" />
        </div>
        <MermaidCodeEditor
          ref="editor"
          id="v13-ast-source"
          v-model="source"
          variant="v13"
          line-numbers
          :highlight-line="error?.line"
          :highlight-range="range"
          :context-range="context"
          @cursor="onCursor"
        />
      </div>

      <div class="diagram panel">
        <div class="bar">
          <span><IconDiagram aria-hidden="true" />Diagram</span>
          <small v-if="error && tree" class="v13-error">Last valid diagram</small>
          <small v-else>Mermaid {{ props.data.versions.v13 }}</small>
        </div>
        <V13Pane ref="pane" side="v13" :version="props.data.versions.v13" fit @pick="pick" />
      </div>

      <div class="tree panel">
        <div class="bar">
          <span><IconTree aria-hidden="true" />Syntax tree</span>
          <small v-if="error && tree" class="v13-error">Last valid tree</small>
          <small v-else>{{ rows.length }} {{ rows.length === 1 ? 'entry' : 'entries' }}</small>
        </div>
        <ol v-if="rows.length" ref="list" aria-label="Abstract syntax tree" :inert="!inSync">
          <li
            v-for="row in visible"
            :key="row.id"
            :class="{ active: current && row.id === current.id, related: related.has(row.id) }"
            :style="{ paddingInlineStart: Math.min(row.depth, 8) * 16 + 6 + 'px' }"
          >
            <button
              v-if="row.branch"
              type="button"
              class="fold"
              :aria-label="(folded.has(row.id) ? 'Expand ' : 'Collapse ') + row.id"
              :aria-expanded="!folded.has(row.id)"
              @click="toggle(row.id)"
            >
              <IconChevron aria-hidden="true" />
            </button>
            <span v-else class="guide" :class="{ child: row.depth }" aria-hidden="true"></span>
            <button
              type="button"
              class="v13-ast-row"
              :aria-pressed="row.id === selected"
              :title="row.type + ' · ' + row.id + '\n' + row.text"
              @click="pick(row.id, true, true)"
              @mouseenter="pick(row.id, false, true)"
            >
              <span class="type" :class="{ branch: row.branch }">{{ row.type }}</span>
              <span class="id">{{ row.id }}</span>
              <span class="offset">{{ row.start }}–{{ row.end }}</span>
            </button>
          </li>
        </ol>
        <p v-else class="empty">
          {{
            error
              ? 'The tree will appear when the diagram renders.'
              : tree
                ? 'No entries in this diagram.'
                : 'Building the tree…'
          }}
        </p>
      </div>

      <div class="inspector">
        <div class="bar">
          <span><IconInspect aria-hidden="true" />{{ error ? 'Diagram error' : 'Selection' }}</span>
          <button
            v-if="current"
            class="action"
            type="button"
            :aria-pressed="pinned"
            @click="pinned = !pinned"
          >
            <IconPin aria-hidden="true" />{{ pinned ? 'Unpin' : 'Pin' }}
          </button>
        </div>
        <template v-if="current">
          <div class="fragment" :title="source.slice(current.start, current.end)">
            {{ current.text }}
          </div>
          <dl aria-live="polite" aria-atomic="true">
            <dt>AST</dt>
            <dd>{{ current.type }} · {{ current.id }}</dd>
            <dt>Source</dt>
            <dd>Line {{ line }} · offsets {{ current.start }}–{{ current.end }}</dd>
            <dt>SVG</dt>
            <dd v-if="svgId">data-ast="{{ svgId }}"</dd>
            <dd v-else>
              {{ family.descendants.length ? 'Child elements' : 'No matching element' }}
            </dd>
          </dl>
        </template>
        <p v-else-if="error" role="status" class="empty v13-error">{{ error.message }}</p>
        <p v-else class="empty">
          {{ inSync ? 'Select a shape or a tree entry to inspect it.' : 'Updating…' }}
        </p>
      </div>
    </div>

    <p class="v13-note">
      <code>mermaid.prepare(text)</code> returns the tree as <code>parse.ast</code>. The AST and SVG
      <code>data-ast</code> IDs are experimental. They can change in any release.
      <a :href="withSiteBase('/config/editors#map-the-diagram-to-its-source-ast')"
        >Map the diagram to its source →</a
      >
    </p>
  </section>
</template>

<style scoped>
.playground {
  --rule: 1px solid var(--vp-c-divider);
  --v13-fit-height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 1fr) minmax(0, 1.04fr);
  grid-template-rows: 240px 204px;
  grid-template-areas: 'source diagram tree' 'inspector diagram tree';
  border: var(--rule);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg);
  box-shadow: 0 3px 10px #12122308;
  color: var(--v13-ink);
  font-size: 0.875rem;
}

.panel {
  display: grid;
  grid-template-rows: 44px minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
}

.bar,
.bar > span,
.bar label,
.hint,
.action,
.fold {
  display: flex;
  align-items: center;
  gap: 7px;
}

.bar {
  gap: 14px;
  padding: 0 15px;
  height: 44px;
  background: var(--v13-surface);
  border-bottom: var(--rule);
  font-weight: 600;
}
.bar > :first-child {
  margin-right: auto;
}
.bar svg {
  width: 17px;
  height: 17px;
}
.bar small,
.action,
.hint {
  font-size: 0.8rem;
  color: var(--vp-c-text-2);
  font-weight: 450;
}
.hint {
  margin-left: auto;
}
.action {
  gap: 4px;
  padding-block: 5px;
}
.action:disabled {
  opacity: 0.5;
}
.action[aria-pressed='true'],
.action:enabled:hover,
.fold:hover {
  color: var(--v13-accent);
}

.source {
  grid-area: source;
}
.source :deep(.cm-focused) {
  box-shadow: inset 0 0 0 2px var(--v13-accent);
}
.source :deep(.cm-ast-range) {
  border-radius: 0;
  box-shadow: 0 2px var(--v13-accent);
}
.diagram {
  grid-area: diagram;
  border-inline: var(--rule);
}
.diagram :deep(.v13-frame) {
  border: none;
  border-radius: 0;
}
.tree {
  grid-area: tree;
}
.tree ol[inert] {
  opacity: 0.65;
}
.tree ol {
  position: relative;
  margin: 0;
  padding: 6px 0;
  overflow: auto;
  overscroll-behavior: contain;
  list-style: none;
}
.tree li,
.v13-ast-row {
  display: flex;
  align-items: center;
  min-width: 0;
}
.tree li {
  border-left: 3px solid transparent;
}
.fold,
.guide {
  flex: 0 0 22px;
  align-self: stretch;
}
.fold {
  justify-content: center;
  color: var(--vp-c-text-2);
}
.fold svg {
  width: 17px;
  height: 17px;
}
.fold[aria-expanded='true'] svg {
  transform: rotate(90deg);
}
.guide.child {
  margin-left: -6px;
  margin-right: 5px;
  border-left: var(--rule);
  position: relative;
}
.guide.child::after {
  content: '';
  position: absolute;
  width: 13px;
  top: 50%;
  border-top: var(--rule);
}
.v13-ast-row {
  flex: 1;
  gap: 10px;
  height: 29px;
  padding-right: 14px;
  font: 0.8125rem/1.5 var(--vp-font-family-mono);
  text-align: left;
}
.tree li.related {
  background: var(--v13-tint);
}
.tree li:hover {
  background: var(--vp-c-bg-soft);
}
.tree li.active {
  background: color-mix(in srgb, var(--v13-accent) 13%, var(--vp-c-bg));
  border-color: var(--v13-accent);
}
.tree button:focus-visible {
  outline-offset: -2px;
}
.type,
.id,
.fragment,
dd {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.type {
  color: var(--vp-c-text-2);
}
.type.branch {
  color: var(--v13-ink);
  font-weight: 600;
}
.id {
  color: var(--v13-accent);
}
.offset {
  margin-left: auto;
  color: var(--vp-c-text-2);
  font-size: 0.75rem;
}
.inspector {
  grid-area: inspector;
  border-top: var(--rule);
  min-width: 0;
  overflow: auto;
}
.inspector .bar {
  background: transparent;
  border: none;
}
.fragment {
  margin: 0 15px 10px;
  padding: 6px 10px;
  border-radius: 6px;
  font: 0.875rem/1.6 var(--vp-font-family-mono);
  color: var(--v13-accent);
  background: var(--v13-tint);
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 3px 18px;
  margin: 0 15px;
  font-size: 0.8125rem;
}
dt {
  color: var(--vp-c-text-2);
}
dd {
  margin: 0;
  font-family: var(--vp-font-family-mono);
}
.empty {
  margin: 12px 16px;
  font-size: 0.8125rem;
  white-space: pre-line;
}
.switcher {
  display: none;
}

@media (max-width: 1000px) {
  .playground {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: 220px 220px 200px;
    grid-template-areas: 'source diagram' 'tree diagram' 'tree inspector';
  }
  .diagram {
    border: none;
  }
  .tree {
    border-top: var(--rule);
  }
  .source,
  .tree {
    border-right: var(--rule);
  }
}
@media (max-width: 699px) {
  .hint {
    display: none;
  }
  .playground {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 346px 140px 224px;
    grid-template-areas: 'diagram' 'inspector' 'detail';
  }
  .source,
  .tree {
    grid-area: detail;
    border: none;
  }
  .panel .bar {
    padding-inline: 10px;
  }
  .source .bar,
  .tree .bar {
    justify-content: flex-end;
    border-top: var(--rule);
  }
  .source label,
  .tree .bar span {
    display: none;
  }
  .show-source .tree,
  .show-tree .source {
    display: none;
  }
  .switcher {
    display: flex;
    grid-area: detail;
    z-index: 1;
    align-self: start;
    justify-self: start;
    height: 44px;
  }
  .switcher button {
    padding: 0 8px;
    font-weight: 550;
  }
  .switcher [aria-pressed='true'] {
    color: var(--v13-accent);
    box-shadow: inset 0 -2px currentColor;
  }
  .inspector .bar {
    height: 36px;
  }
  .inspector {
    position: relative;
  }
  .inspector:has(.fragment) .bar span {
    visibility: hidden;
  }
  .fragment {
    position: absolute;
    top: 4px;
    left: 0;
    right: 64px;
    padding: 2px 5px;
    margin: 0 10px;
  }
  dl {
    margin: 0 10px;
  }
  .action svg {
    display: none;
  }
  .inspector .empty {
    margin-top: 0;
  }
  .bar,
  dl {
    gap: 2px 10px;
  }
  .v13-ast-row {
    height: 36px;
  }
  .bar > :first-child svg {
    display: none;
  }
  .switcher button:focus-visible {
    outline-offset: -3px;
  }
}
</style>
