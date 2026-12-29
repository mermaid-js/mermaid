<script setup lang="ts">
import { onContentUpdated } from 'vitepress';
import { nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useOutlineNavigation } from './outlineNavigation.js';

useOutlineNavigation();

const host = shallowRef<HTMLElement | null>(null);
const query = ref('');
const empty = ref(false);

// VitePress exposes slots around the whole sidebar. Place the filter inside the
// syntax group so it follows that group's native expand and collapse behavior.
onContentUpdated(async () => {
  query.value = '';
  await nextTick();
  const sidebar = document.querySelector('.VPSidebar');
  if (!sidebar) return;

  const group = sidebar.querySelector('.level-0:has([data-diagrams]) > .items');
  if (group && group !== host.value?.parentElement) {
    // Keep tab order consistent with the visual order, before the first result.
    host.value = document.createElement('div');
    host.value.className = 'diagram-filter';
    group.prepend(host.value);
  }
  await nextTick();
  const current = sidebar.querySelector('.is-active > .item > a');
  if (!current) return;

  // Scroll only the drawer, preserving the article's scroll position and hash.
  const { top, bottom } = current.getBoundingClientRect();
  const sidebarRect = sidebar.getBoundingClientRect();
  const navHeight = sidebar.querySelector('.curtain')?.clientHeight ?? 0;
  const filterHeight = group?.contains(current) ? (host.value?.offsetHeight ?? 0) : 0;
  if (top < sidebarRect.top + navHeight + filterHeight || bottom > sidebarRect.bottom) {
    sidebar.scrollTop += top - sidebarRect.top - sidebar.clientHeight / 2;
  }
});

onBeforeUnmount(() => host.value?.remove());

watch(query, (value) => {
  const term = value.trim().toLowerCase();
  let count = 0;
  for (const item of host.value?.parentElement?.querySelectorAll<HTMLElement>('.is-link') ?? []) {
    item.hidden = !item.textContent?.toLowerCase().includes(term);
    if (!item.hidden) count++;
  }
  empty.value = !!term && count === 0;
});
</script>

<template>
  <Teleport v-if="host" :to="host">
    <label :class="{ filtering: query.trim() }">
      <span class="mdi mdi-magnify" aria-hidden="true"></span>
      <input
        v-model="query"
        type="search"
        placeholder="Filter diagrams"
        aria-label="Filter diagrams"
      />
    </label>
    <p v-if="empty" role="status">No diagrams found</p>
  </Teleport>
</template>

<style>
.diagram-filter {
  position: sticky;
  z-index: 1;
  /* Sticky offsets start inside the sidebar padding, including the desktop navbar. */
  top: 0;
  padding: 6px 0 8px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 13px;
}

@media (max-width: 959px) {
  .diagram-filter {
    top: -32px;
  }
}

.diagram-filter label {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 9px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
}

.diagram-filter label:focus-within {
  border-color: var(--vp-c-brand-1);
}

.diagram-filter input {
  width: 100%;
  min-width: 0;
  line-height: 24px;
}

.diagram-filter .mdi {
  font-size: 17px;
}

.diagram-filter p {
  padding: 8px;
}

/* Include the alphabetical list in searches without changing its saved state. */
.VPSidebar .items:has(> .diagram-filter .filtering) > .collapsible > .item {
  display: none;
}

.VPSidebar .items:has(> .diagram-filter .filtering) > .collapsible > .items {
  display: block;
  padding: 0;
  border: none;
}
</style>
