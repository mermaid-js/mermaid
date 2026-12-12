<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { data as schemaData } from '../configSchema.data.js';
import type { ConfigItem, ConfigScopeMeta } from '../configSchemaLoader.js';

type CopyFormat = 'yaml' | 'js';

interface TextSegment {
  code: boolean;
  text: string;
}

const query = ref('');
const selectedScope = ref<string>('global');
const showDeprecated = ref(false);
const showAllDiagrams = ref(false);
const copyFormat = ref<CopyFormat>('yaml');
const copiedPath = ref<string | null>(null);
const expandedDetails = ref<Set<string>>(new Set());
const expandedEnums = ref<Set<string>>(new Set());

onMounted(() => {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q');
  const sc = params.get('scope');
  if (q) {
    query.value = q;
    selectedScope.value = 'all';
  } else if (sc) {
    selectedScope.value = sc;
  } else if (window.location.hash) {
    const targetId = window.location.hash.slice(1);
    const match = schemaData.items.find((i) => anchorId(i.path) === targetId);
    if (match) {
      if (!match.active) showDeprecated.value = true;
      selectedScope.value = match.scope;
    }
  }
});

function anchorId(path: string): string {
  return path.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase();
}

function splitInlineCode(text: string): TextSegment[] {
  if (!text) return [];
  const parts = text.split(/(`[^`]+`)/g);
  const out: TextSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      out.push({ code: true, text: part.slice(1, -1) });
    } else {
      out.push({ code: false, text: part });
    }
  }
  return out;
}

function toggleSet(target: Set<string>, key: string): Set<string> {
  const next = new Set(target);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

const coreScopes = computed(() => schemaData.scopes.filter((s) => s.group === 'core'));
const diagramScopes = computed(() =>
  schemaData.scopes.filter(
    (s) => s.group === 'diagram' && (showDeprecated.value ? s.activeCount + s.deprecatedCount > 0 : s.activeCount > 0)
  )
);

const visibleDiagramScopes = computed(() =>
  showAllDiagrams.value ? diagramScopes.value : diagramScopes.value.slice(0, 12)
);

function countForScope(s: ConfigScopeMeta): number {
  return showDeprecated.value ? s.activeCount + s.deprecatedCount : s.activeCount;
}

const totalCount = computed(() =>
  schemaData.items.filter((i) => (showDeprecated.value ? true : i.active)).length
);

// When the user types in the search box, search across ALL scopes if they haven't picked a specific one,
// or filter within the active scope with a 1-click "Search all scopes" prompt.
const effectiveScope = computed(() =>
  query.value.trim().length > 0 && selectedScope.value === 'global' ? 'all' : selectedScope.value
);

const filteredItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  const scope = effectiveScope.value;

  return schemaData.items.filter((item) => {
    if (!showDeprecated.value && !item.active) return false;
    if (scope !== 'all' && item.scope !== scope) return false;
    // In 'all' view without search, avoid repeating sharedBase diagram keys 30+ times
    if (scope === 'all' && !q && item.sharedBase && item.scope !== 'flowchart') return false;
    if (!q) return true;
    return (
      item.path.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      (item.pluginPackage?.toLowerCase().includes(q) ?? false) ||
      (item.enumValues?.some((v) => v.toLowerCase().includes(q)) ?? false) ||
      (item.legacyAliases?.some((a) => a.toLowerCase().includes(q)) ?? false)
    );
  });
});

// Order groups cleanly: Global -> Plugins & Layouts -> Diagrams -> Theme Variables
const groupedSections = computed(() => {
  const scopeOrder = [
    'global',
    'plugins',
    ...diagramScopes.value.map((s) => s.id),
    'themeVariables',
  ];
  const labelMap = new Map(schemaData.scopes.map((s) => [s.id, s.label]));
  const buckets = new Map<string, ConfigItem[]>();

  for (const item of filteredItems.value) {
    const list = buckets.get(item.scope) ?? [];
    list.push(item);
    buckets.set(item.scope, list);
  }

  return scopeOrder
    .filter((id) => buckets.has(id))
    .map((id) => ({
      id,
      label: labelMap.get(id) ?? id,
      items: buckets.get(id)!,
    }));
});

function buildSnippet(item: ConfigItem): string {
  const parts = item.path.split('.');
  const val = item.sampleValue;
  const useJs = copyFormat.value === 'js' || item.integratorOnly;

  if (useJs) {
    if (parts.length === 1) {
      return `mermaid.initialize({\n  ${parts[0]}: ${val},\n});`;
    }
    if (parts.length === 2) {
      const k0 = parts[0]!.includes('-') ? `'${parts[0]}'` : parts[0];
      return `mermaid.initialize({\n  ${k0}: {\n    ${parts[1]}: ${val},\n  },\n});`;
    }
    return `mermaid.initialize({ /* ${item.path}: ${val} */ });`;
  }

  // YAML frontmatter
  if (parts.length === 1) {
    return `---\nconfig:\n  ${parts[0]}: ${val}\n---`;
  }
  if (parts.length === 2) {
    return `---\nconfig:\n  ${parts[0]}:\n    ${parts[1]}: ${val}\n---`;
  }
  return `---\nconfig:\n  # ${item.path}: ${val}\n---`;
}

function copyLabelFor(item: ConfigItem): string {
  if (copiedPath.value === item.path) return 'Copied ✓';
  return copyFormat.value === 'js' || item.integratorOnly ? 'Copy JS' : 'Copy YAML';
}

async function copyItem(item: ConfigItem) {
  try {
    await navigator.clipboard.writeText(buildSnippet(item));
    copiedPath.value = item.path;
    setTimeout(() => {
      if (copiedPath.value === item.path) copiedPath.value = null;
    }, 1500);
  } catch {
    // Clipboard unavailable
  }
}
</script>

<template>
  <div class="cr-root">
    <!-- Controls Toolbar -->
    <div class="cr-toolbar">
      <div class="cr-search-row">
        <div class="cr-search-wrap">
          <input
            v-model="query"
            type="search"
            class="cr-search"
            placeholder="Search options (e.g. theme, curve, nodeSpacing, actor, elk, limits)…"
            aria-label="Search configuration options"
          />
          <button
            v-if="query"
            type="button"
            class="cr-clear-btn"
            aria-label="Clear search"
            @click="query = ''"
          >
            ✕
          </button>
        </div>

        <div class="cr-toolbar-right">
          <div class="cr-seg" role="group" aria-label="Copy snippet format">
            <button
              type="button"
              class="cr-seg-btn"
              :class="{ active: copyFormat === 'yaml' }"
              @click="copyFormat = 'yaml'"
            >
              YAML
            </button>
            <button
              type="button"
              class="cr-seg-btn"
              :class="{ active: copyFormat === 'js' }"
              @click="copyFormat = 'js'"
            >
              JS
            </button>
          </div>

          <label class="cr-toggle">
            <input v-model="showDeprecated" type="checkbox" />
            <span>Deprecated v12 keys</span>
          </label>
        </div>
      </div>

      <!-- Core Scopes -->
      <div class="cr-scopes">
        <div class="cr-scope-row">
          <span class="cr-scope-label">Scope:</span>
          <button
            type="button"
            class="cr-pill"
            :class="{ active: effectiveScope === 'all' }"
            @click="selectedScope = 'all'"
          >
            All <span class="cr-count">{{ totalCount }}</span>
          </button>
          <button
            v-for="s in coreScopes"
            :key="s.id"
            type="button"
            class="cr-pill"
            :class="{ active: effectiveScope === s.id }"
            @click="selectedScope = s.id"
          >
            {{ s.label }} <span class="cr-count">{{ countForScope(s) }}</span>
          </button>
        </div>

        <!-- Diagram Scopes -->
        <div class="cr-scope-row">
          <span class="cr-scope-label">Diagrams:</span>
          <button
            v-for="s in visibleDiagramScopes"
            :key="s.id"
            type="button"
            class="cr-pill cr-pill-sm"
            :class="{ active: effectiveScope === s.id }"
            @click="selectedScope = s.id"
          >
            {{ s.label }} <span class="cr-count">{{ countForScope(s) }}</span>
          </button>
          <button
            v-if="diagramScopes.length > 12"
            type="button"
            class="cr-more-btn"
            @click="showAllDiagrams = !showAllDiagrams"
          >
            {{ showAllDiagrams ? 'Fewer ▴' : `+${diagramScopes.length - 12} more ▾` }}
          </button>
        </div>
      </div>

      <!-- Active status summary -->
      <div class="cr-meta-bar">
        <span>
          Showing <strong>{{ filteredItems.length }}</strong>
          {{ filteredItems.length === 1 ? 'option' : 'options' }}
          <template v-if="effectiveScope !== 'all'">
            in <code>{{ effectiveScope }}</code>
          </template>
          <template v-if="query.trim()"> matching “{{ query.trim() }}”</template>
        </span>
        <button
          v-if="query.trim() && effectiveScope !== 'all'"
          type="button"
          class="cr-more-btn"
          @click="selectedScope = 'all'"
        >
          Search across all scopes →
        </button>
      </div>
    </div>

    <!-- Empty State -->
    <div v-if="groupedSections.length === 0" class="cr-empty">
      <p>
        No configuration options found
        <template v-if="query.trim()">for <code>{{ query.trim() }}</code></template>.
      </p>
      <div class="cr-empty-actions">
        <button v-if="effectiveScope !== 'all'" type="button" class="cr-pill" @click="selectedScope = 'all'">
          Search all scopes
        </button>
        <button v-if="!showDeprecated" type="button" class="cr-pill" @click="showDeprecated = true">
          Include deprecated v12 keys
        </button>
      </div>
    </div>

    <!-- Grouped Option Cards -->
    <section v-for="group in groupedSections" :key="group.id" class="cr-section">
      <header class="cr-section-head">
        <h2 :id="`scope-${group.id}`" class="cr-section-title">
          {{ group.label }}
          <span class="cr-section-count">{{ group.items.length }}</span>
        </h2>
      </header>

      <div class="cr-list">
        <article
          v-for="item in group.items"
          :id="anchorId(item.path)"
          :key="`${item.scope}:${item.path}`"
          class="cr-card"
          :class="{ 'cr-card-deprecated': !item.active }"
        >
          <div class="cr-card-top">
            <div class="cr-key-group">
              <a :href="`#${anchorId(item.path)}`" class="cr-key">{{ item.path }}</a>

              <!-- Type badge (or enum summary) -->
              <span v-if="!item.enumValues" class="cr-badge cr-type">{{ item.type }}</span>
              <button
                v-else
                type="button"
                class="cr-badge cr-type cr-enum-toggle"
                @click="expandedEnums = toggleSet(expandedEnums, item.path)"
              >
                {{ item.enumValues.slice(0, 3).join(' | ') }}
                <template v-if="item.enumValues.length > 3">
                  {{ expandedEnums.has(item.path) ? '▴' : `+${item.enumValues.length - 3} ▾` }}
                </template>
              </button>

              <!-- Default badge -->
              <span v-if="item.defaultValue !== undefined" class="cr-badge cr-default">
                default: {{ item.defaultValue }}
              </span>

              <!-- Integrator-only lock badge -->
              <span
                v-if="item.integratorOnly"
                class="cr-badge cr-lock"
                title="Cannot be set from diagram YAML frontmatter or %%{init}%% directives"
              >
                initialize() only
              </span>

              <!-- Plugin package badge -->
              <span v-if="item.pluginPackage" class="cr-badge cr-plugin">
                {{ item.pluginPackage }}
              </span>

              <!-- Deprecated / Removed / Moved status badge -->
              <span v-if="!item.active" class="cr-badge cr-status-warn">
                {{ item.status }}
              </span>
            </div>

            <button
              v-if="item.active"
              type="button"
              class="cr-copy-btn"
              @click="copyItem(item)"
            >
              {{ copyLabelFor(item) }}
            </button>
          </div>

          <!-- Expanded enum values list -->
          <div v-if="item.enumValues && expandedEnums.has(item.path)" class="cr-enums">
            <code v-for="val in item.enumValues" :key="val" class="cr-enum-val">{{ val }}</code>
          </div>

          <!-- Concise 1-2 sentence summary -->
          <p v-if="item.summary" class="cr-desc">
            <template v-for="(seg, idx) in splitInlineCode(item.summary)" :key="idx">
              <code v-if="seg.code">{{ seg.text }}</code>
              <template v-else>{{ seg.text }}</template>
            </template>
            <button
              v-if="item.details && item.active"
              type="button"
              class="cr-inline-more"
              @click="expandedDetails = toggleSet(expandedDetails, item.path)"
            >
              {{ expandedDetails.has(item.path) ? 'Less ▴' : 'Details ▾' }}
            </button>
          </p>

          <!-- Optional extra details -->
          <p v-if="item.details && expandedDetails.has(item.path)" class="cr-details">
            <template v-for="(seg, idx) in splitInlineCode(item.details)" :key="idx">
              <code v-if="seg.code">{{ seg.text }}</code>
              <template v-else>{{ seg.text }}</template>
            </template>
          </p>

          <!-- Legacy aliases or v13 replacement note -->
          <p v-if="item.legacyAliases?.length" class="cr-subnote">
            Legacy alias:
            <code v-for="al in item.legacyAliases" :key="al" class="cr-alias">{{ al }}</code>
          </p>
          <p v-if="!item.active && item.replacement" class="cr-subnote cr-replacement">
            <strong>v13 replacement:</strong>
            <template v-for="(seg, idx) in splitInlineCode(item.replacement)" :key="idx">
              <code v-if="seg.code">{{ seg.text }}</code>
              <template v-else>{{ seg.text }}</template>
            </template>
          </p>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cr-root {
  display: flex;
  flex-direction: column;
  gap: 24px;
  margin-top: 12px;
}

.cr-toolbar {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.cr-search-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.cr-search-wrap {
  position: relative;
  flex: 1 1 280px;
}

.cr-search {
  width: 100%;
  padding: 8px 32px 8px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 0.9rem;
  line-height: 1.4;
}

.cr-search:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}

.cr-clear-btn {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: none;
  color: var(--vp-c-text-2);
  cursor: pointer;
  font-size: 0.85rem;
  padding: 2px 4px;
}

.cr-toolbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.cr-seg {
  display: inline-flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  background: var(--vp-c-bg);
}

.cr-seg-btn {
  padding: 5px 11px;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.cr-seg-btn.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.cr-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  color: var(--vp-c-text-2);
  cursor: pointer;
  user-select: none;
}

.cr-scopes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cr-scope-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cr-scope-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--vp-c-text-2);
  min-width: 68px;
}

.cr-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}

.cr-pill-sm {
  padding: 3px 9px;
  font-size: 0.76rem;
}

.cr-pill:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.cr-pill.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.cr-count {
  font-size: 0.7rem;
  opacity: 0.75;
  font-family: var(--vp-font-family-mono);
}

.cr-more-btn {
  border: none;
  background: none;
  color: var(--vp-c-brand-1);
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 6px;
}

.cr-meta-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 0.8rem;
  color: var(--vp-c-text-2);
}

.cr-empty {
  padding: 32px 20px;
  border: 1px dashed var(--vp-c-divider);
  border-radius: 10px;
  text-align: center;
  color: var(--vp-c-text-2);
}

.cr-empty-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

.cr-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cr-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.cr-section-title {
  margin: 0 !important;
  padding: 0 0 6px !important;
  border-bottom: 1px solid var(--vp-c-divider) !important;
  border-top: none !important;
  width: 100%;
  font-size: 1.15rem !important;
  display: flex;
  align-items: center;
  gap: 8px;
}

.cr-section-count {
  font-size: 0.76rem;
  font-weight: 500;
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  padding: 1px 8px;
  border-radius: 999px;
}

.cr-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cr-card {
  padding: 12px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cr-card-deprecated {
  opacity: 0.78;
  border-style: dashed;
}

.cr-card-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cr-key-group {
  min-width: 0;
  overflow-wrap: anywhere;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cr-key {
  font-family: var(--vp-font-family-mono);
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--vp-c-text-1);
  text-decoration: none;
}

.cr-key:hover {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}

.cr-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 6px;
  font-family: var(--vp-font-family-mono);
  font-size: 0.72rem;
  line-height: 1.45;
}

.cr-type {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-2);
  border: 1px solid transparent;
}

.cr-enum-toggle {
  cursor: pointer;
}

.cr-enum-toggle:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.cr-default {
  max-width: 100%;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-1);
}

.cr-lock {
  background: rgba(234, 179, 8, 0.14);
  color: var(--vp-c-warning-1, #ca8a04);
}

.cr-plugin {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.cr-status-warn {
  background: var(--vp-c-danger-soft);
  color: var(--vp-c-danger-1);
  text-transform: uppercase;
  font-weight: 600;
}

.cr-copy-btn {
  padding: 3px 9px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
}

.cr-copy-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.cr-enums {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 4px 0 2px;
}

.cr-enum-val {
  font-size: 0.74rem;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
}

.cr-desc,
.cr-details {
  margin: 0 !important;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.cr-details {
  padding-top: 4px;
  border-top: 1px dashed var(--vp-c-divider);
}

.cr-inline-more {
  margin-left: 6px;
  border: none;
  background: none;
  color: var(--vp-c-brand-1);
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  padding: 0;
}

.cr-subnote {
  margin: 0 !important;
  font-size: 0.78rem;
  color: var(--vp-c-text-2);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.cr-alias {
  font-size: 0.73rem;
}
</style>
