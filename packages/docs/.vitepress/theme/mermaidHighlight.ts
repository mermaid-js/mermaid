import { createLanguageService } from '@mermaid-js/language-service';
import type { LanguageService } from '@mermaid-js/language-service';

let servicePromise: Promise<LanguageService> | null = null;
let readyService: LanguageService | null = null;
let docCounter = 0;

/**
 * Shared singleton Mermaid LanguageService preloaded once for both static
 * semantic-token highlighting and live CodeMirror 6 editor instances.
 */
export function getLanguageService(): Promise<LanguageService> {
  if (!servicePromise) {
    servicePromise = (async () => {
      const service = createLanguageService();
      await service.preload();
      readyService = service;
      return service;
    })();
  }
  return servicePromise;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderTokensToHtml(service: LanguageService, code: string): string {
  const uri = `docs://highlight/${++docCounter}.mmd`;
  try {
    const doc = service.update(uri, code);
    const tokens = doc.lineSemanticTokens();
    if (tokens.length === 0) {
      return escapeHtml(code);
    }

    const lines = doc.lines();
    let html = '';
    let cursor = 0;

    for (const token of tokens) {
      const start = lines.offset(token.line, token.character);
      const end = Math.min(code.length, start + token.length);
      if (start < cursor || end <= start) continue;

      if (start > cursor) {
        html += escapeHtml(code.slice(cursor, start));
      }
      const cls = [token.type, ...token.modifiers].map((name) => `cm-mermaid-${name}`).join(' ');
      html += `<span class="${cls}">${escapeHtml(code.slice(start, end))}</span>`;
      cursor = end;
    }

    if (cursor < code.length) {
      html += escapeHtml(code.slice(cursor));
    }
    return html;
  } finally {
    service.close(uri);
  }
}

/**
 * Synchronously highlights Mermaid code if the language service is already
 * preloaded, otherwise returns HTML-escaped plain text.
 */
export function highlightMermaidSync(code: string): string {
  if (!readyService) return escapeHtml(code);
  return renderTokensToHtml(readyService, code);
}

/**
 * Highlights Mermaid code into `<span class="cm-mermaid-*">` HTML using
 * `@mermaid-js/language-service` semantic tokens (covers all 33 v13 diagram types).
 */
export async function highlightMermaidHtml(code: string): Promise<string> {
  const service = await getLanguageService();
  return renderTokensToHtml(service, code);
}
