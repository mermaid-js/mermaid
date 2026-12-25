<script setup lang="ts">
import { useEventListener, useIntersectionObserver, useTimeoutFn } from '@vueuse/core';
import { useData } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { withSiteBase } from '../theme/siteBase.js';
import type { AstTree } from '../astDemo.js';
import type { Side } from '../v13Demo.js';

/**
 * One Mermaid version in its own sandboxed iframe (`public/v13-demo/v12.html` or `v13.html`).
 * The iframe is created when the pane comes near the viewport or gets its first request, so a
 * page with many panes does not load Mermaid many times up front.
 */

export interface PaneReply {
  type: string;
  height?: number;
  renders?: number;
  text?: string;
  times?: number[];
  ast?: AstTree;
  drawn?: string[];
  clicked?: boolean;
  /** `highlight`: the id that was drawn and marked, or `null`. */
  id?: string | null;
}

/** What a failed request rejects with. `code`, `line` and `column` come from v13 only. */
export interface PaneError {
  message: string;
  code?: string;
  line?: number;
  column?: number;
}

interface Progress {
  done: number;
  total: number;
}

interface Pending {
  resolve: (reply: PaneReply) => void;
  reject: (error: PaneError) => void;
  onProgress?: (progress: Progress) => void;
}

const props = withDefaults(
  defineProps<{
    side: Side;
    version: string;
    /** Height in px, set by a parent that lines several panes up. */
    height?: number;
    /** Fit a diagram to the comparison panel, including when the viewport changes. */
    fit?: boolean;
    minHeight?: number;
    maxHeight?: number;
    /** Keeps the iframe out of sight, for a pane that only parses. */
    hidden?: boolean;
  }>(),
  { height: undefined, minHeight: 200, maxHeight: 640, hidden: false }
);

const emit = defineEmits<{
  height: [height: number];
  /** The `data-ast` of a hovered or clicked diagram element, once the pane has sent an AST. */
  pick: [id: string, clicked: boolean];
}>();

const { isDark } = useData();

const root = ref<HTMLElement>();
const frame = ref<HTMLIFrameElement>();
const active = ref(false);
const contentHeight = ref(0);
const loadFailed = ref(false);

const pending = new Map<number, Pending>();
let nextRequestId = 0;
let markLoaded: () => void;
let failLoad: (error: PaneError) => void;
const loaded = new Promise<void>((resolve, reject) => {
  markLoaded = resolve;
  failLoad = (error) => {
    loadFailed.value = true;
    reject(error);
  };
});
// A request that is never sent leaves `loaded` without a handler.
loaded.catch(() => undefined);
const { start: startLoadTimer, stop: stopLoadTimer } = useTimeoutFn(
  () => failLoad({ message: 'The demo did not load.' }),
  30_000,
  { immediate: false }
);

// The frame's height includes its top and bottom border (`box-sizing: border-box`). Without
// this the pane is 2px shorter than its content and shows a scrollbar.
const FRAME_BORDER = 2;

const frameHeight = computed(() => {
  if (props.fit) return 'var(--v13-fit-height)';
  const wanted = (props.height ?? contentHeight.value) + FRAME_BORDER;
  return `${Math.min(props.maxHeight, Math.max(props.minHeight, wanted))}px`;
});

// The pane is sandboxed without `allow-same-origin`, so its origin is opaque and the target
// origin has to be '*'. Only diagram text, colours and options are sent.
const send = (message: Record<string, unknown>) => {
  frame.value?.contentWindow?.postMessage(message, '*');
};

const onMessage = (event: MessageEvent) => {
  if (!frame.value || event.source !== frame.value.contentWindow) {
    return;
  }
  const msg = event.data as
    | (PaneReply & PaneError & Progress & { requestId?: number | null })
    | null;
  if (!msg || typeof msg !== 'object') {
    return;
  }
  if (msg.type === 'ready') {
    send({ type: 'load', version: props.version });
    return;
  }
  if (msg.type === 'loaded') {
    stopLoadTimer();
    markLoaded();
    return;
  }
  if (msg.type === 'picked') {
    if (typeof msg.id === 'string') {
      emit('pick', msg.id, msg.clicked === true);
    }
    return;
  }
  if (msg.type === 'error' && msg.requestId === null) {
    failLoad({ message: String(msg.message) });
    return;
  }
  const request = typeof msg.requestId === 'number' ? pending.get(msg.requestId) : undefined;
  if (!request) {
    return;
  }
  if (msg.type === 'progress') {
    request.onProgress?.({ done: msg.done, total: msg.total });
    return;
  }
  pending.delete(msg.requestId as number);
  if (msg.type === 'error') {
    request.reject({
      message: String(msg.message),
      code: msg.code,
      line: msg.line,
      column: msg.column,
    });
    return;
  }
  if (typeof msg.height === 'number') {
    contentHeight.value = msg.height;
    emit('height', msg.height);
  }
  request.resolve(msg);
};

/**
 * Sends one request to the pane and resolves with its reply. The site's current light or dark
 * setting and background go along unless the payload sets its own.
 */
const request = async (
  type: 'render' | 'parse' | 'vars' | 'race' | 'ast' | 'highlight',
  payload: Record<string, unknown> = {},
  onProgress?: (progress: Progress) => void
): Promise<PaneReply> => {
  active.value = true;
  await loaded;
  const requestId = ++nextRequestId;
  return new Promise<PaneReply>((resolve, reject) => {
    pending.set(requestId, { resolve, reject, onProgress });
    send({
      dark: isDark.value,
      background: getComputedStyle(document.documentElement).getPropertyValue('--vp-c-bg').trim(),
      ...payload,
      type,
      requestId,
    });
  });
};

defineExpose({ request, loadFailed });

useEventListener('message', onMessage);

const { stop: stopObserver, isSupported: hasObserver } = useIntersectionObserver(
  root,
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      active.value = true;
      stopObserver();
    }
  },
  { rootMargin: '600px' }
);

// Without IntersectionObserver the pane loads at once. Only in the browser: on the server
// there is never an observer, and deciding there would put the iframe into the static HTML,
// where it loads and reports `ready` before this component listens for it.
onMounted(() => {
  if (!hasObserver.value) {
    active.value = true;
  }
});

watch(active, (on) => on && startLoadTimer(), { immediate: true });

onBeforeUnmount(() => {
  pending.clear();
});
</script>

<template>
  <div ref="root" class="v13-pane-frame" :class="{ 'v13-pane-hidden': hidden }">
    <iframe
      v-if="active"
      ref="frame"
      class="v13-frame"
      :style="{ height: frameHeight }"
      :src="withSiteBase(`/v13-demo/${side}.html${fit ? '#out' : ''}`)"
      :title="`Diagram rendered by Mermaid ${version}`"
      :tabindex="hidden ? -1 : undefined"
      :aria-hidden="hidden ? 'true' : undefined"
      sandbox="allow-scripts"
      referrerpolicy="no-referrer"
    ></iframe>
    <div v-else class="v13-frame" :style="{ height: frameHeight }"></div>
  </div>
</template>

<style scoped>
.v13-frame {
  display: block;
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
}

/* Not `display: none`: the pane still has to run. */
.v13-pane-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
