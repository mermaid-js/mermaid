/**
 * Diagnostics as Monaco markers: every model of the language gets its markers when it opens
 * or is switched to the language, again after edits (debounced, as the CodeMirror linter is,
 * D98), and loses them and its service document when it closes or changes language.
 */
import { diagnosticMessage } from '@mermaid-js/language-service';
import type { Diagnostic, LanguageService, Severity } from '@mermaid-js/language-service';
import type * as Monaco from 'monaco-editor';
import { snapshotOf, toRange } from './convert.ts';
import type { TextModel } from './convert.ts';
import { watchModels } from './watch.ts';
import type { MonacoModelEditor } from './watch.ts';

const SEVERITIES: Record<Severity, keyof typeof Monaco.MarkerSeverity> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
};

type MonacoMarkers = Pick<typeof Monaco, 'MarkerSeverity'> & {
  editor: MonacoModelEditor & Pick<typeof Monaco.editor, 'setModelMarkers'>;
};

/**
 * The markers of `diagnostics` on `model`: the message with what was expected (as the LSP
 * server and core's `formatDiagnostic` give it), the related places as `relatedInformation`.
 */
export function toMarkers(
  monaco: Pick<typeof Monaco, 'MarkerSeverity'>,
  model: TextModel,
  diagnostics: readonly Diagnostic[]
): Monaco.editor.IMarkerData[] {
  return diagnostics.map((d) => ({
    severity: monaco.MarkerSeverity[SEVERITIES[d.severity]],
    code: d.code,
    message: diagnosticMessage(d),
    source: 'mermaid',
    ...toRange(model, d.range),
    ...(d.related?.length
      ? {
          relatedInformation: d.related.map((r) => ({
            resource: model.uri,
            message: r.message,
            ...toRange(model, r.range),
          })),
        }
      : {}),
  }));
}

/**
 * Keep markers of every `languageId` model in step with the service. Returns the disposable
 * that stops it and clears the markers it set.
 */
export function watchDiagnostics(
  monaco: MonacoMarkers,
  service: LanguageService,
  languageId: string,
  delay = 150
): Monaco.IDisposable {
  const publish = (model: TextModel) => {
    monaco.editor.setModelMarkers(
      model,
      languageId,
      toMarkers(monaco, model, snapshotOf(service, model).diagnostics())
    );
  };
  return watchModels(monaco.editor, languageId, delay, publish, (model) => {
    monaco.editor.setModelMarkers(model, languageId, []);
    service.close(model.uri.toString());
  });
}
