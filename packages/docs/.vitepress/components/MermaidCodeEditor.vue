<script lang="ts">
import { lazyOnce } from '../theme/lazyOnce.js';
import { getLanguageService } from '../theme/mermaidHighlight.js';

interface CodeMirrorBundle {
  Compartment: typeof import('@codemirror/state').Compartment;
  EditorState: typeof import('@codemirror/state').EditorState;
  RangeSetBuilder: typeof import('@codemirror/state').RangeSetBuilder;
  CMView: typeof import('@codemirror/view').EditorView;
  Decoration: typeof import('@codemirror/view').Decoration;
  keymap: typeof import('@codemirror/view').keymap;
  cmLineNumbers: typeof import('@codemirror/view').lineNumbers;
  highlightActiveLine: typeof import('@codemirror/view').highlightActiveLine;
  defaultKeymap: typeof import('@codemirror/commands').defaultKeymap;
  history: typeof import('@codemirror/commands').history;
  historyKeymap: typeof import('@codemirror/commands').historyKeymap;
  insertNewlineKeepIndent: typeof import('@codemirror/commands').insertNewlineKeepIndent;
  indentWithTab: typeof import('@codemirror/commands').indentWithTab;
  HighlightStyle: typeof import('@codemirror/language').HighlightStyle;
  syntaxHighlighting: typeof import('@codemirror/language').syntaxHighlighting;
  tags: typeof import('@lezer/highlight').tags;
  mermaid: typeof import('@mermaid-js/language-service-codemirror').mermaid;
  service: Awaited<ReturnType<typeof getLanguageService>>;
}

// One load for every editor on the page. A failed load is tried again by the next editor
// that mounts or is hovered, instead of leaving all of them dead until a reload (#9309).
export const preloadCodeMirror: () => Promise<CodeMirrorBundle> = lazyOnce(() =>
  Promise.all([
    import('@codemirror/state'),
    import('@codemirror/view'),
    import('@codemirror/commands'),
    import('@codemirror/language'),
    import('@lezer/highlight'),
    import('@mermaid-js/language-service-codemirror'),
    getLanguageService(),
  ]).then(([stateMod, viewMod, cmdMod, langMod, lezerMod, mmdMod, service]) => ({
    Compartment: stateMod.Compartment,
    EditorState: stateMod.EditorState,
    RangeSetBuilder: stateMod.RangeSetBuilder,
    CMView: viewMod.EditorView,
    Decoration: viewMod.Decoration,
    keymap: viewMod.keymap,
    cmLineNumbers: viewMod.lineNumbers,
    highlightActiveLine: viewMod.highlightActiveLine,
    defaultKeymap: cmdMod.defaultKeymap,
    history: cmdMod.history,
    historyKeymap: cmdMod.historyKeymap,
    insertNewlineKeepIndent: cmdMod.insertNewlineKeepIndent,
    indentWithTab: cmdMod.indentWithTab,
    HighlightStyle: langMod.HighlightStyle,
    syntaxHighlighting: langMod.syntaxHighlighting,
    tags: lezerMod.tags,
    mermaid: mmdMod.mermaid,
    service,
  }))
);
</script>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { Compartment, Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

const props = withDefaults(
  defineProps<{
    id?: string;
    modelValue: string;
    autoFocus?: boolean;
    variant?: 'inline' | 'stage' | 'v13';
    lineNumbers?: boolean;
    highlightLine?: number;
    /** A span of the text to mark, as UTF-16 offsets (`to` excluded). */
    highlightRange?: { from: number; to: number } | null;
    /** A span around `highlightRange` to mark more lightly, such as its statement. */
    contextRange?: { from: number; to: number } | null;
    initialClickCoords?: { x: number; y: number } | null;
    /** The accessible name of the editable text, for screen readers. */
    label?: string;
  }>(),
  {
    id: undefined,
    autoFocus: false,
    variant: 'inline',
    lineNumbers: false,
    highlightLine: undefined,
    highlightRange: null,
    contextRange: null,
    initialClickCoords: null,
    label: 'Mermaid diagram source',
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  ready: [];
  /** The cursor offset, when the user moves it. */
  cursor: [offset: number];
}>();

const host = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
let highlightCompartment: Compartment | null = null;
let buildHighlightExt: ((lineNo?: number) => Extension) | null = null;
let rangeCompartment: Compartment | null = null;
type Span = { from: number; to: number } | null | undefined;
let buildRangeExt: ((range: Span, context: Span) => Extension) | null = null;
let updatingFromProp = false;
// Set on unmount. The editor is built after two awaits, and a view made after the
// component is gone would never be destroyed.
let disposed = false;

onMounted(async () => {
  if (!host.value) return;

  const {
    Compartment: CMCompartment,
    EditorState,
    RangeSetBuilder,
    CMView,
    Decoration,
    keymap,
    cmLineNumbers,
    highlightActiveLine,
    defaultKeymap,
    history,
    historyKeymap,
    insertNewlineKeepIndent,
    indentWithTab,
    HighlightStyle,
    syntaxHighlighting,
    tags,
    mermaid,
    service,
  } = await preloadCodeMirror();

  if (disposed || !host.value) return;

  const mermaidExt = await mermaid({ service });
  if (disposed || !host.value) return;
  highlightCompartment = new CMCompartment();
  const errorLineDeco = Decoration.line({ class: 'cm-error-line' });

  buildHighlightExt = (lineNo?: number): Extension => {
    if (!lineNo || lineNo < 1) return [];
    return CMView.decorations.compute(['doc'], (state) => {
      const builder = new RangeSetBuilder<ReturnType<typeof Decoration.line>>();
      if (lineNo <= state.doc.lines) {
        const line = state.doc.line(lineNo);
        builder.add(line.from, line.from, errorLineDeco);
      }
      return builder.finish();
    });
  };

  rangeCompartment = new CMCompartment();
  const rangeDeco = Decoration.mark({ class: 'cm-ast-range' });
  const contextDeco = Decoration.mark({ class: 'cm-ast-context' });
  buildRangeExt = (range, context) => {
    if (!range && !context) return [];
    return CMView.decorations.compute(['doc'], (state) => {
      const marks = [];
      for (const [span, deco] of [
        [context, contextDeco],
        [range, rangeDeco],
      ] as const) {
        if (!span) continue;
        const from = Math.max(0, Math.min(span.from, state.doc.length));
        const to = Math.max(from, Math.min(span.to, state.doc.length));
        if (from < to) marks.push(deco.range(from, to));
      }
      return Decoration.set(marks, true);
    });
  };

  // Match the exact CSS-variable token colors used by static `.cm-mermaid-*` spans
  // so there is zero color shift between static <pre> and live CodeMirror 6.
  const mermaidHighlightStyle = HighlightStyle.define([
    {
      tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword],
      color: 'var(--mmd-tok-keyword)',
      fontWeight: '500',
    },
    { tag: [tags.string, tags.special(tags.string)], color: 'var(--mmd-tok-string)' },
    { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--mmd-tok-operator)' },
    { tag: [tags.number, tags.bool], color: 'var(--mmd-tok-number)' },
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment],
      color: 'var(--mmd-tok-comment)',
      fontStyle: 'italic',
    },
    {
      tag: [tags.variableName, tags.propertyName, tags.attributeName],
      color: 'var(--mmd-tok-variable)',
    },
    {
      tag: [tags.typeName, tags.className, tags.namespace],
      color: 'var(--mmd-tok-class)',
      fontWeight: '500',
    },
    { tag: [tags.function(tags.variableName), tags.labelName], color: 'var(--mmd-tok-function)' },
    { tag: [tags.atom, tags.constant(tags.variableName)], color: 'var(--mmd-tok-enum)' },
    { tag: [tags.meta, tags.processingInstruction], color: 'var(--mmd-tok-macro)' },
  ]);

  const isStage = props.variant === 'stage';
  const isV13 = props.variant === 'v13';

  const baseTheme = CMView.theme({
    '&': {
      backgroundColor: 'transparent',
      color: 'inherit',
      fontSize: isStage ? 'clamp(13px, 1.2vw, 15px)' : isV13 ? '0.8125rem' : '14px',
      fontFamily: 'var(--vp-font-family-mono)',
    },
    '.cm-scroller': {
      fontFamily: 'var(--vp-font-family-mono)',
      lineHeight: isStage ? '1.65' : isV13 ? (props.lineNumbers ? '1.7' : '1.5') : '24px',
      overflow: 'auto',
    },
    '.cm-content': {
      padding: isStage
        ? '10px clamp(6px, 1.2vw, 16px)'
        : isV13
          ? props.lineNumbers
            ? '14px 12px'
            : '12px'
          : '20px 24px',
      caretColor: 'var(--vp-c-brand-1)',
    },
    '.cm-line': {
      padding: '0',
    },
    '.cm-error-line': {
      backgroundColor: 'var(--vp-c-danger-soft)',
    },
    '.cm-ast-range': {
      backgroundColor: 'rgba(224, 9, 95, 0.18)',
      borderRadius: '3px',
    },
    '.cm-ast-context': {
      backgroundColor: 'rgba(224, 9, 95, 0.1)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      borderRight: isV13 ? 'none' : '1px solid rgba(255, 255, 255, 0.08)',
      color: isV13 ? '#898b9e' : '#6e7681',
      paddingRight: '6px',
    },
    '.cm-activeLine': {
      backgroundColor: isStage
        ? 'rgba(255, 255, 255, 0.04)'
        : 'color-mix(in srgb, var(--vp-c-text-1) 4%, transparent)',
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: 'rgba(224, 9, 95, 0.22) !important',
    },
    '.cm-cursor': {
      borderLeftColor: 'var(--vp-c-brand-1)',
      borderLeftWidth: '2px',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--vp-c-bg-elv)',
      border: '1px solid var(--vp-c-divider)',
      borderRadius: '8px',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
      color: 'var(--vp-c-text-1)',
      fontSize: '0.78rem',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'rgba(224, 9, 95, 0.14)',
      color: 'var(--vp-c-text-1)',
    },
  });

  const extensions: Extension[] = [
    history(),
    keymap.of([
      { key: 'Enter', run: insertNewlineKeepIndent, shift: insertNewlineKeepIndent },
      indentWithTab,
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    ...(props.id ? [CMView.contentAttributes.of({ id: props.id })] : []),
    CMView.contentAttributes.of({ 'aria-label': props.label }),
    ...(props.lineNumbers ? [cmLineNumbers()] : []),
    highlightCompartment.of(buildHighlightExt(props.highlightLine)),
    rangeCompartment.of(buildRangeExt(props.highlightRange, props.contextRange)),
    highlightActiveLine(),
    syntaxHighlighting(mermaidHighlightStyle),
    mermaidExt,
    baseTheme,
    CMView.updateListener.of((update) => {
      if (update.docChanged && !updatingFromProp) {
        emit('update:modelValue', update.state.doc.toString());
      }
      if (update.selectionSet && update.view.hasFocus) {
        emit('cursor', update.state.selection.main.head);
      }
    }),
  ];

  const state = EditorState.create({
    doc: props.modelValue,
    extensions,
  });

  view = new CMView({
    state,
    parent: host.value,
  });

  emit('ready');
  if (props.autoFocus) {
    requestAnimationFrame(() => {
      if (!view) return;
      if (props.initialClickCoords) {
        const pos = view.posAtCoords(props.initialClickCoords);
        if (pos !== null) {
          view.dispatch({ selection: { anchor: pos } });
        }
      }
      view.focus();
    });
  }
});

watch(
  () => props.modelValue,
  (next) => {
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === next) return;
    updatingFromProp = true;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: next },
    });
    updatingFromProp = false;
  }
);

watch(
  () => props.highlightLine,
  (lineNo) => {
    if (!view || !highlightCompartment || !buildHighlightExt) return;
    view.dispatch({
      effects: highlightCompartment.reconfigure(buildHighlightExt(lineNo)),
    });
  }
);

watch(
  () => [props.highlightRange, props.contextRange] as const,
  ([range, context]) => {
    if (!view || !rangeCompartment || !buildRangeExt) return;
    view.dispatch({ effects: rangeCompartment.reconfigure(buildRangeExt(range, context)) });
  }
);

// Follow an external selection without moving focus or scrolling the surrounding page.
const revealOffset = (offset: number) => {
  view?.requestMeasure({
    read(editor) {
      const line = editor.lineBlockAt(Math.min(offset, editor.state.doc.length));
      const top = line.top + editor.documentPadding.top;
      const { scrollTop, clientHeight } = editor.scrollDOM;
      if (top < scrollTop || top + line.height > scrollTop + clientHeight) {
        return top - (clientHeight - line.height) / 2;
      }
      return undefined;
    },
    write(top, editor) {
      if (top !== undefined) editor.scrollDOM.scrollTop = top;
    },
  });
};

defineExpose({ focus: () => view?.focus(), revealOffset });

onUnmounted(() => {
  disposed = true;
  view?.destroy();
  view = null;
});
</script>

<template>
  <div ref="host" class="mmd-cm-host" :class="[`mmd-cm-${variant}`]"></div>
</template>

<style scoped>
.mmd-cm-host {
  width: 100%;
}

.mmd-cm-stage,
.mmd-cm-v13 {
  height: 100%;
  min-height: 0;
}

.mmd-cm-stage {
  color: #e6edf3;
}

.mmd-cm-stage :deep(.cm-editor),
.mmd-cm-v13 :deep(.cm-editor) {
  height: 100%;
}
</style>
