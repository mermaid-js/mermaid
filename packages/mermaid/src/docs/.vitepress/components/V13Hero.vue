<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { withSiteBase } from '../theme/siteBase.js';

type Side = 'v12' | 'v13';

interface SiteData {
  released: boolean;
  versions: Record<Side, string>;
}

interface PaneState {
  loaded: boolean;
  error: string;
  height: number;
}

const SIDES: Side[] = ['v12', 'v13'];
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 640;

const SAMPLE = `architecture-beta
    group api(cloud)[API]

    service db(database)[Database] in api
    service disk1(disk)[Storage] in api
    service disk2(disk)[Storage] in api
    service server(server)[Server] in api

    db:L -- R:server
    disk1:T -- B:server
    disk2:T -- B:db
`;

const { isDark } = useData();

const data = ref<SiteData>();
const dataError = ref('');
const source = ref(SAMPLE);
const frames = ref<Partial<Record<Side, HTMLIFrameElement>>>({});
const panes = ref<Record<Side, PaneState>>({
  v12: { loaded: false, error: '', height: MIN_HEIGHT },
  v13: { loaded: false, error: '', height: MIN_HEIGHT },
});

let requestId = 0;
let debounce: ReturnType<typeof setTimeout> | undefined;

const paneSrc = (side: Side) => withSiteBase(`/v13-demo/${side}.html`);

// Both panes share one height, so the two renders line up.
const paneHeight = computed(() => {
  const tallest = Math.max(...SIDES.map((side) => panes.value[side].height));
  return `${Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, tallest))}px`;
});

const setFrame = (side: Side, el: unknown) => {
  frames.value[side] = (el as HTMLIFrameElement | null) ?? undefined;
};

const sideOf = (source: MessageEventSource | null): Side | undefined =>
  SIDES.find((side) => frames.value[side]?.contentWindow === source);

// The panes are sandboxed without `allow-same-origin`, so their origin is opaque and the
// target origin has to be '*'. Nothing but the diagram text and the theme is sent.
const send = (side: Side, message: Record<string, unknown>) => {
  frames.value[side]?.contentWindow?.postMessage(message, '*');
};

const render = (side: Side) => {
  if (!panes.value[side].loaded) {
    return;
  }
  send(side, {
    type: 'render',
    source: source.value,
    dark: isDark.value,
    background: getComputedStyle(document.documentElement).getPropertyValue('--vp-c-bg').trim(),
    requestId,
  });
};

const renderBoth = () => {
  requestId++;
  SIDES.forEach(render);
};

const onMessage = (event: MessageEvent) => {
  const side = sideOf(event.source);
  const msg = event.data as {
    type?: string;
    message?: string;
    height?: number;
    requestId?: number | null;
  } | null;
  if (!side || !msg || typeof msg !== 'object' || !data.value) {
    return;
  }
  const pane = panes.value[side];
  if (msg.type === 'ready') {
    send(side, { type: 'load', version: data.value.versions[side] });
  } else if (msg.type === 'loaded') {
    pane.loaded = true;
    render(side);
  } else if (msg.type === 'rendered' && msg.requestId === requestId) {
    pane.error = '';
    pane.height = Number(msg.height) || MIN_HEIGHT;
  } else if (msg.type === 'error' && (msg.requestId === null || msg.requestId === requestId)) {
    pane.error = String(msg.message ?? 'Unknown error');
    pane.height = MIN_HEIGHT;
  }
};

watch(source, () => {
  clearTimeout(debounce);
  debounce = setTimeout(renderBoth, 300);
});

// The docs theme flips its CSS variables on the same tick; read them after it has.
watch(isDark, () => requestAnimationFrame(renderBoth));

onMounted(async () => {
  window.addEventListener('message', onMessage);
  try {
    const response = await fetch(withSiteBase('/v13-demo/site-data.json'));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data.value = (await response.json()) as SiteData;
  } catch (e) {
    dataError.value = `Could not load the demo data: ${e instanceof Error ? e.message : String(e)}`;
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('message', onMessage);
  clearTimeout(debounce);
});
</script>

<template>
  <section class="v13-hero">
    <h1 class="v13-hero-title">
      {{ data?.released ? 'Mermaid v13 is here.' : 'Mermaid v13 is in beta.' }}
    </h1>
    <p class="v13-hero-sub">Same diagram text. A new engine underneath.</p>

    <p v-if="dataError" class="v13-hero-error" role="alert">{{ dataError }}</p>

    <div class="v13-hero-grid">
      <div class="v13-pane v13-pane-source">
        <label class="v13-pane-label" for="v13-hero-source">Source</label>
        <textarea
          id="v13-hero-source"
          v-model="source"
          class="v13-source"
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
        ></textarea>
        <p class="v13-note">Rendered in your browser. Nothing is uploaded.</p>
      </div>

      <div v-for="side in SIDES" :key="side" class="v13-pane" :class="`v13-pane-${side}`">
        <span class="v13-pane-label">{{ data ? data.versions[side] : side }}</span>
        <iframe
          v-if="data"
          :ref="(el) => setFrame(side, el)"
          class="v13-frame"
          :style="{ height: paneHeight }"
          :src="paneSrc(side)"
          :title="`Diagram rendered by Mermaid ${data.versions[side]}`"
          sandbox="allow-scripts"
          referrerpolicy="no-referrer"
        ></iframe>
        <div v-else class="v13-frame" :style="{ height: paneHeight }"></div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.v13-hero {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.v13-hero-title {
  font-size: 2rem;
  line-height: 1.2;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.v13-hero-sub {
  font-size: 1.125rem;
  color: var(--vp-c-text-2);
}

.v13-hero-error {
  color: var(--vp-c-danger-1);
}

.v13-hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  margin-top: 12px;
}

/* Below about 700px the panes stack: source, then v12, then v13. */
@media (min-width: 700px) {
  .v13-hero-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .v13-pane-source {
    grid-column: 1 / -1;
  }
}

@media (min-width: 1100px) {
  .v13-hero-grid {
    grid-template-columns: minmax(0, 4fr) minmax(0, 5fr) minmax(0, 5fr);
  }

  .v13-pane-source {
    grid-column: auto;
  }
}

.v13-pane {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.v13-pane-label {
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

.v13-source,
.v13-frame {
  display: block;
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
}

.v13-source {
  flex: 1;
  min-height: 240px;
  padding: 12px;
  resize: vertical;
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
  line-height: 1.5;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
  white-space: pre;
  overflow: auto;
}

.v13-source:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}

.v13-note {
  font-size: 0.8125rem;
  color: var(--vp-c-text-2);
}
</style>
