import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import jsonLang from 'shiki/langs/json.mjs';
import mermaidLang from 'shiki/langs/mermaid.mjs';
import yamlLang from 'shiki/langs/yaml.mjs';
import githubDarkDefault from 'shiki/themes/github-dark-default.mjs';
import githubLightDefault from 'shiki/themes/github-light-default.mjs';

const highlighter = createHighlighterCoreSync({
  themes: [githubDarkDefault, githubLightDefault],
  langs: [mermaidLang, jsonLang, yamlLang],
  engine: createJavaScriptRegexEngine(),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export type EditorColorScheme = 'dark' | 'light';

/**
 * Highlights raw Mermaid (including v13 `json\n{...}` and `yaml\n...` blocks)
 * into plain per-line `<span>` HTML with zero wrapper `<pre>` elements so it
 * aligns 1-to-1 behind a transparent `<textarea>` overlay.
 */
export function highlightMermaidLive(code: string, scheme: EditorColorScheme = 'dark'): string {
  const theme = scheme === 'dark' ? 'github-dark-default' : 'github-light-default';
  const kwColor = scheme === 'dark' ? '#ff7b72' : '#cf222e';

  const rawLines = code.split('\n');
  const firstTrimmed = rawLines[0]?.trim() ?? '';

  let htmlLines: string[];

  if ((firstTrimmed === 'json' || firstTrimmed === 'yaml') && rawLines.length > 1) {
    const headerHtml = `<span style="color:${kwColor}">${escapeHtml(rawLines[0]!)}</span>`;
    const body = rawLines.slice(1).join('\n');
    const { tokens } = highlighter.codeToTokens(body, {
      lang: firstTrimmed,
      theme,
    });
    const bodyLines = tokens.map((line) =>
      line
        .map((tok) =>
          tok.color
            ? `<span style="color:${tok.color}">${escapeHtml(tok.content)}</span>`
            : escapeHtml(tok.content)
        )
        .join('')
    );
    htmlLines = [headerHtml, ...bodyLines];
  } else {
    // Shiki's TextMate `mermaid` grammar activates inside a ```mermaid code fence.
    const fenced = `\`\`\`mermaid\n${code}\n\`\`\``;
    const { tokens } = highlighter.codeToTokens(fenced, {
      lang: 'mermaid',
      theme,
    });
    const innerTokens = tokens.slice(1, -1);
    htmlLines = innerTokens.map((line) =>
      line
        .map((tok) =>
          tok.color
            ? `<span style="color:${tok.color}">${escapeHtml(tok.content)}</span>`
            : escapeHtml(tok.content)
        )
        .join('')
    );
  }

  // If the textarea ends with a trailing newline, append a space on the final
  // line so `<pre>` reserves the exact same trailing line height as `<textarea>`.
  const joined = htmlLines.join('\n');
  return code.endsWith('\n') ? `${joined} ` : joined;
}
