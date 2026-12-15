<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useEventListener } from '@vueuse/core';
import { diagramData } from '@mermaid-js/examples';
import { buildGallery, matchesExample, type GalleryExample } from './exampleGallery.js';
import ExampleDialog from './ExampleDialog.vue';

const examples = buildGallery(diagramData);
const groups = [...new Map(examples.map((item) => [item.type, item.group]))].sort((a, b) =>
  a[1].localeCompare(b[1])
);
const type = ref('');
const query = ref('');
const selected = ref<GalleryExample>();
const drafts = reactive(new Map<string, string>());
const results = computed(() =>
  examples.filter((item) => matchesExample(item, type.value, query.value))
);
const count = computed(() => new Set(results.value.map((item) => item.type)).size);

function reset() {
  query.value = '';
  type.value = '';
}

function followHash() {
  const hash = location.hash.slice(1);
  if (groups.some(([id]) => id === hash)) {
    reset();
    type.value = hash;
  }
  selected.value = examples.find((item) => item.id === hash);
}

function close() {
  if (location.hash.slice(1) === selected.value?.id) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  selected.value = undefined;
}
onMounted(followHash);
useEventListener('hashchange', followHash);
</script>
<template>
  <div class="examples">
    <div class="intro">
      <span>Open a diagram and edit its code to see a live preview.</span>
      <span class="count" role="status"
        >{{ results.length }} {{ results.length === 1 ? 'example' : 'examples' }} · {{ count }}
        {{ count === 1 ? 'type' : 'types' }}</span
      >
    </div>
    <div class="filters">
      <label>
        <span class="mdi mdi-magnify" aria-hidden="true"></span>
        <input
          v-model="query"
          type="search"
          aria-label="Search examples or syntax"
          placeholder="Search examples or syntax…"
        />
      </label>
      <select v-model="type" aria-label="Diagram type">
        <option value="">All types</option>
        <option v-for="[id, name] in groups" :key="id" :value="id">{{ name }}</option>
      </select>
    </div>
    <div v-if="results.length" class="examples-grid">
      <article v-for="item in results" :key="item.id" class="tile">
        <div class="thumbnail" aria-hidden="true" inert>
          <Mermaid
            :id="'gallery-' + item.id"
            :show-code="false"
            :graph="encodeURIComponent(item.code)"
          />
        </div>
        <button type="button" aria-haspopup="dialog" @click="selected = item">
          <small>{{
            item.group.replace(' Diagram', '').replace('Entity Relationship', 'ER diagram')
          }}</small>
          {{ item.title }}
          <span class="mdi mdi-arrow-top-right" aria-hidden="true"></span>
        </button>
      </article>
    </div>
    <div v-else class="empty">
      No examples found. <button type="button" @click="reset">Clear filters</button>
    </div>
    <ExampleDialog
      v-if="selected"
      :key="selected.id"
      :example="selected"
      :initial-code="drafts.get(selected.id) ?? selected.code"
      @close="close"
      @change="drafts.set(selected.id, $event)"
    />
  </div>
</template>
<style scoped>
:global(.VPDoc:has(.examples) .content-container),
:global(.VPDoc:has(.examples) .content) {
  max-width: 1100px !important;
  width: 100%;
}
.examples {
  container-type: inline-size;
}
.intro,
.filters,
.filters label {
  display: flex;
  gap: 12px;
  align-items: center;
}
.intro {
  flex-wrap: wrap;
  justify-content: space-between;
  color: var(--vp-c-text-2);
  margin: 8px 0 22px;
  font-size: 15px;
  line-height: 1.5;
}
.count {
  font-size: 13px;
}
.filters {
  margin-bottom: 22px;
}
.filters label,
.filters select {
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  height: 44px;
  border-radius: 10px;
  padding: 0 14px;
  font-size: 14px;
}
.filters label {
  flex: 1;
  min-width: 0;
  gap: 9px;
}
.filters .mdi {
  font-size: 18px;
  color: var(--vp-c-text-2);
}
.filters input {
  min-width: 0;
  width: 100%;
  outline: none;
}
.filters select {
  appearance: auto;
  max-width: 35%;
  cursor: pointer;
}
.filters label:focus-within,
.filters select:focus-visible,
.tile:focus-within {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
.examples-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.tile {
  position: relative;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  overflow: hidden;
}
.tile:hover {
  border-color: var(--vp-c-brand-1);
}
.thumbnail :deep(.mmd-example) {
  margin: 0;
  border: none;
  box-shadow: none;
  border-radius: 0;
}
.thumbnail :deep(.mmd-example-stage) {
  padding: 14px;
  overflow: hidden;
}
.thumbnail :deep(.mermaid-diagram) {
  height: 156px;
  min-height: 0;
}
.thumbnail :deep(.mermaid-diagram.pending)::before {
  content: 'Rendering preview…';
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.thumbnail :deep(.mermaid-diagram > svg) {
  width: 100%;
  max-width: 100% !important;
  height: 100%;
  margin: 0;
}
.tile button {
  display: block;
  width: 100%;
  text-align: left;
  padding: 13px 35px 15px 16px;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 14px;
  line-height: 1.4;
  font-weight: 600;
  outline: none;
}
.tile button::after {
  content: '';
  position: absolute;
  inset: 0;
}
.tile small {
  display: block;
  margin-bottom: 3px;
  font-size: 12px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
}
.tile .mdi {
  position: absolute;
  right: 14px;
  bottom: 19px;
  font-size: 18px;
  color: var(--vp-c-text-2);
}
.empty {
  text-align: center;
  padding: 48px 10px;
}
.empty button {
  color: var(--vp-c-brand-1);
}
@container (max-width:790px) {
  .examples-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-width:630px) {
  .intro {
    gap: 5px;
    font-size: 14px;
    margin-bottom: 15px;
  }
  .filters {
    gap: 7px;
    flex-wrap: wrap;
    margin-bottom: 17px;
  }
  .filters label,
  .filters select {
    padding: 0 8px;
    height: 39px;
    font-size: 13px;
  }
  .examples-grid {
    gap: 9px;
  }
  .thumbnail :deep(.mmd-example-stage) {
    padding: 9px;
  }
  .thumbnail :deep(.mermaid-diagram) {
    height: 119px;
  }
  .tile button {
    font-size: 13px;
    padding: 10px;
  }
  .tile .mdi {
    display: none;
  }
}
@container (max-width:380px) {
  .filters select {
    width: 100%;
    max-width: none;
  }
}
</style>
