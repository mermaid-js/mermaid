import type { LanguageService } from '@mermaid-js/language-service';
import { lazyOnce } from './lazyOnce.js';

let readyService: LanguageService | null = null;
let docCounter = 0;

/**
 * Shared singleton Mermaid LanguageService preloaded once for both static
 * semantic-token highlighting and live CodeMirror 6 editor instances.
 *
 * The language service is imported on the first call: this module is part of the theme
 * chunk that every page loads. A failed load is tried again on the next call (#9309).
 */
export const getLanguageService: () => Promise<LanguageService> = lazyOnce(async () => {
  const { createLanguageService } = await import('@mermaid-js/language-service');
  const service = createLanguageService();
  await service.preload();
  readyService = service;
  return service;
});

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
