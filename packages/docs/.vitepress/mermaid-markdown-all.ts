import type { MarkdownRenderer } from 'vitepress';
import { fileURLToPath } from 'node:url';
import { repoLinkToGitHub } from './repoLinks.js';
import { expandVirtualIncludes } from './virtualIncludes.js';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

const MermaidExample = (md: MarkdownRenderer) => {
  md.core.ruler.before('normalize', 'mermaid-virtual-includes', (state) => {
    state.src = expandVirtualIncludes(state.src);
  });

  // Links from a page to a source file of the repository go to GitHub on the built site.
  md.core.ruler.push('mermaid-repo-links', (state) => {
    const relativePath = (state.env as { relativePath?: string }).relativePath;
    if (!relativePath) return;
    for (const block of state.tokens) {
      for (const token of block.children ?? []) {
        if (token.type !== 'link_open') continue;
        const href = token.attrGet('href');
        const url = href ? repoLinkToGitHub(href, relativePath, REPO_ROOT) : undefined;
        if (url) token.attrSet('href', url);
      }
    }
  });

  const defaultRenderer = md.renderer.rules.fence;

  if (!defaultRenderer) {
    throw new Error('defaultRenderer is undefined');
  }

  md.renderer.rules.fence = (tokens, index, options, env, slf) => {
    const token = tokens[index];
    const language = token.info.trim();
    if (language.startsWith('mermaid')) {
      const key = index;
      return `
      <Suspense> 
      <template #default>
      <Mermaid id="mermaid-${key}" :showCode="${
        language === 'mermaid-example' || language === 'mermaid-collapsed'
      }" :collapsed="${language === 'mermaid-collapsed'}" graph="${encodeURIComponent(token.content)}"></Mermaid>
      </template>
        <!-- loading state via #fallback slot -->
        <template #fallback>
          Loading...
        </template>
      </Suspense>
`;
    } else if (language === 'warning') {
      return `<div class="warning custom-block"><p class="custom-block-title">WARNING</p><p>${token.content}</p></div>`;
    } else if (language === 'note' || language === 'info') {
      return `<div class="info custom-block"><p class="custom-block-title">${language.toUpperCase()}</p><p>${token.content}</p></div>`;
    } else if (language === 'tip') {
      return `<div class="tip custom-block"><p class="custom-block-title">TIP</p><p>${token.content}</p></div>`;
    } else if (language === 'danger') {
      return `<div class="danger custom-block"><p class="custom-block-title">DANGER</p><p>${token.content}</p></div>`;
    } else if (language === 'regexp') {
      // shiki doesn't yet support regexp code blocks, but the javascript
      // one still makes RegExes look good
      token.info = 'javascript';
      // use trimEnd to move trailing `\n` outside if the JavaScript regex `/` block
      token.content = `/${token.content.trimEnd()}/\n`;
      return defaultRenderer(tokens, index, options, env, slf);
    } else if (language === 'jison') {
      return `<div class="language-">
      <button class="copy"></button>
      <span class="lang">jison</span>
      <pre>
      <code>${token.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code>
      </pre>
      </div>`;
    }

    return defaultRenderer(tokens, index, options, env, slf);
  };
};

export default MermaidExample;
