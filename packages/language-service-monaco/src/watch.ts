import type * as Monaco from 'monaco-editor';
import type { TextModel } from './convert.ts';

export type MonacoModelEditor = Pick<
  typeof Monaco.editor,
  'getModels' | 'onDidCreateModel' | 'onDidChangeModelLanguage'
>;

/**
 * Check models of `languageId` when they open or change to the language, and after
 * debounced edits. Stop watching when they close or change away from the language.
 */
export function watchModels(
  editor: MonacoModelEditor,
  languageId: string,
  delay: number,
  onCheck: (model: TextModel) => void,
  onUnwatch?: (model: TextModel) => void
): Monaco.IDisposable {
  const watched = new Map<TextModel, () => void>();
  const unwatch = (model: TextModel) => {
    const stop = watched.get(model);
    if (!stop) return;
    watched.delete(model);
    stop();
    onUnwatch?.(model);
  };
  const watch = (model: TextModel) => {
    if (model.getLanguageId() !== languageId || watched.has(model)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = model.onDidChangeContent(() => {
      if (watched.get(model) !== stop) return;
      clearTimeout(timer);
      timer = setTimeout(() => onCheck(model), delay);
    });
    const disposing = model.onWillDispose(() => unwatch(model));
    const stop = () => {
      clearTimeout(timer);
      changed.dispose();
      disposing.dispose();
    };
    watched.set(model, stop);
    onCheck(model);
  };
  for (const model of editor.getModels()) watch(model);
  const created = editor.onDidCreateModel(watch);
  const retyped = editor.onDidChangeModelLanguage(({ model }) => {
    if (model.getLanguageId() === languageId) watch(model);
    else unwatch(model);
  });
  return {
    dispose() {
      created.dispose();
      retyped.dispose();
      for (const model of [...watched.keys()]) unwatch(model);
    },
  };
}
