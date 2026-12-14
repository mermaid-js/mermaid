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

export type EditorColorScheme = 'dark' | 'light';

const inlineLines = (code: string, lang: 'mermaid' | 'json' | 'yaml', theme: string): string[] =>
  highlighter
    .codeToHtml(code, { lang, theme, structure: 'inline' })
    .split('<br>');

/**
 * Highlights raw Mermaid (including v13 `json\n{...}` and `yaml\n...` blocks)
 * into per-line inline `<span>` HTML using Shiki's built-in `structure: 'inline'`.
 */
export function highlightMermaidLive(code: string, scheme: EditorColorScheme = 'dark'): string {
  const theme = scheme === 'dark' ? 'github-dark-default' : 'github-light-default';
  const kwColor = scheme === 'dark' ? '#ff7b72' : '#cf222e';

  const rawLines = code.split('\n');
  const firstTrimmed = rawLines[0]?.trim() ?? '';

  let htmlLines: string[];

  if ((firstTrimmed === 'json' || firstTrimmed === 'yaml') && rawLines.length > 1) {
    const headerText = highlighter.codeToHtml(rawLines[0]!, {
      lang: 'mermaid',
      theme,
      structure: 'inline',
    });
    const plainHeader = headerText.replace(/<[^>]+>/g, '');
    const headerHtml = `<span style="color:${kwColor}">${plainHeader}</span>`;
    const body = rawLines.slice(1).join('\n');
    htmlLines = [headerHtml, ...inlineLines(body, firstTrimmed, theme)];
  } else {
    // Shiki's TextMate `mermaid` grammar activates inside a ```mermaid code fence.
    const fenced = `\`\`\`mermaid\n${code}\n\`\`\``;
    htmlLines = inlineLines(fenced, 'mermaid', theme).slice(1, -1);
  }

  const joined = htmlLines.join('\n');
  return code.endsWith('\n') ? `${joined} ` : joined;
}
