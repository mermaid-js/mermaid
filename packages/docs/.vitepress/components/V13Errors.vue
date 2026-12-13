<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Side, SiteData } from '../v13Demo.js';
import V13Pane, { type PaneError } from './V13Pane.vue';
import V13Source from './V13Source.vue';

/** I5: the same broken source, parsed by both versions, with each version's own error. */

const props = defineProps<{ data: SiteData }>();

const SIDES: Side[] = ['v12', 'v13'];

const SAMPLE = `sequenceDiagram
    Alice->>Bob: Is the order paid?
    Bob-x
    Bob-->>Alice: Yes
`;

const source = ref(SAMPLE);
const panes = ref<Partial<Record<Side, InstanceType<typeof V13Pane>>>>({});
// `undefined`: not parsed yet. `null`: parsed without an error.
const errors = ref<Record<Side, PaneError | null | undefined>>({ v12: undefined, v13: undefined });

let debounce: ReturnType<typeof setTimeout> | undefined;
let run = 0;

const parse = () => {
  const mine = ++run;
  for (const side of SIDES) {
    panes.value[side]?.request('parse', { source: source.value }).then(
      () => {
        if (mine === run) {
          errors.value[side] = null;
        }
      },
      (error: PaneError) => {
        if (mine === run) {
          errors.value[side] = error;
        }
      }
    );
  }
};

watch(source, () => {
  clearTimeout(debounce);
  debounce = setTimeout(parse, 300);
});

onMounted(parse);

onBeforeUnmount(() => clearTimeout(debounce));
</script>

<template>
  <section id="errors" class="v13-section">
    <h2 class="v13-h2">Find the exact syntax error</h2>
    <p class="v13-lead">
      v13 reports an error code, line and column. Try deleting the highlighted line to fix this
      sequence diagram.
    </p>

    <div class="v13-grid v13-grid-3">
      <V13Source
        id="v13-errors-source"
        v-model="source"
        label="Broken source"
        :rows="6"
        :highlight-line="errors.v13?.line"
      />

      <div class="v13-col">
        <span class="v13-label">{{ props.data.versions.v12 }} error</span>
        <pre v-if="errors.v12" class="v13-output v13-error-message">{{ errors.v12.message }}</pre>
        <p v-else class="v13-output v13-output-empty">
          {{ errors.v12 === null ? 'No error.' : 'Loading…' }}
        </p>
      </div>

      <div class="v13-col">
        <span class="v13-label">{{ props.data.versions.v13 }} error</span>
        <div v-if="errors.v13" class="v13-output">
          <dl class="v13-error-fields">
            <div>
              <dt>code</dt>
              <dd>{{ errors.v13.code ?? '–' }}</dd>
            </div>
            <div>
              <dt>line</dt>
              <dd>{{ errors.v13.line ?? '–' }}</dd>
            </div>
            <div>
              <dt>column</dt>
              <dd>{{ errors.v13.column ?? '–' }}</dd>
            </div>
          </dl>
          <pre class="v13-error-message">{{ errors.v13.message }}</pre>
        </div>
        <p v-else class="v13-output v13-output-empty">
          {{ errors.v13 === null ? 'No error.' : 'Loading…' }}
        </p>
      </div>
    </div>

    <p class="v13-note">
      <code>initialize</code>, <code>render</code>, <code>parse</code> and <code>run</code> keep
      their v12 signatures.
    </p>
    <V13Pane
      v-for="side in SIDES"
      :key="side"
      :ref="(el) => (panes[side] = el as InstanceType<typeof V13Pane>)"
      :side="side"
      :version="props.data.versions[side]"
      hidden
    />
  </section>
</template>

<style scoped>
.v13-output {
  flex: 1;
}
.v13-error-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 0 0 10px;
}

.v13-error-fields dt {
  font-family: var(--vp-font-family-base);
  font-size: 0.75rem;
  color: var(--vp-c-text-2);
}

.v13-error-fields dd {
  color: var(--v13-accent);
  margin: 0;
  font-weight: 600;
}

.v13-error-message {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
}
</style>
