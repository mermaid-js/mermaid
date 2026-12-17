/**
 * Turns the server-rendered HTML of a component into the text a Markdown reader can use: its
 * headings, paragraphs, list items and code. The llms export uses it for pages whose body is a
 * Vue component, so the text comes from what the page shows and cannot drift from it (#9309).
 *
 * It reads the HTML that VitePress writes, not HTML in general: no parser dependency, and no
 * support for unclosed tags.
 */

export interface HtmlToMarkdownOptions {
  /** A class of the element to read. Everything outside it is left out. */
  rootClass: string;
  /** Scheme and host that a link starting with `/` is resolved against. */
  origin: string;
}

interface Block {
  tag: string;
  text: string;
}

/** Controls and decoration: their text is not content. */
const SKIPPED = new Set([
  'script',
  'style',
  'svg',
  'button',
  'label',
  'nav',
  'fieldset',
  'iframe',
  'select',
  'textarea',
]);
const VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'wbr']);
const BLOCK_PREFIX: Readonly<Record<string, string>> = {
  h1: '# ',
  h2: '## ',
  h3: '### ',
  h4: '#### ',
  p: '',
  li: '- ',
  summary: '',
  dt: '',
  dd: '',
  pre: '',
};
const INLINE_MARK: Readonly<Record<string, string>> = { code: '`', strong: '**', b: '**' };
/** What a pane or an output shows before its script runs. */
const PLACEHOLDER = 'Loading…';

const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
  '&amp;': '&',
};

const decode = (text: string): string =>
  text.replace(/&(?:lt|gt|quot|#39|nbsp|amp);/g, (entity) => ENTITIES[entity] ?? entity);

const attribute = (attributes: string, name: string): string | undefined =>
  new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];

/** The HTML from the root element's opening tag on, or `undefined` when the page has none. */
const fromRoot = (html: string, rootClass: string): string | undefined => {
  const open = new RegExp(`<[a-z0-9]+\\b[^>]*\\bclass="(?:[^"]*\\s)?${rootClass}(?:\\s[^"]*)?"`);
  const index = html.search(open);
  return index < 0 ? undefined : html.slice(index);
};

const blockText = ({ tag, text }: Block): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line === '' || line === PLACEHOLDER) {
    return '';
  }
  if (tag === 'pre') {
    return `\`\`\`\n${text.replace(/\s+$/, '')}\n\`\`\``;
  }
  return tag === 'code' ? `\`${line}\`` : BLOCK_PREFIX[tag] + line;
};

/** List items stay together: the other blocks are separated by an empty line. */
const joinBlocks = (blocks: Block[]): string => {
  let markdown = '';
  let previous: Block | undefined;
  for (const block of blocks) {
    const text = blockText(block);
    if (text === '') {
      continue;
    }
    const separator = previous?.tag === 'li' && block.tag === 'li' ? '\n' : '\n\n';
    markdown += previous ? separator + text : text;
    previous = block;
  }
  return markdown;
};

export const htmlToMarkdown = (
  html: string,
  { rootClass, origin }: HtmlToMarkdownOptions
): string => {
  const source = fromRoot(html.replace(/<!--[\s\S]*?-->/g, ''), rootClass);
  if (source === undefined) {
    return '';
  }
  const blocks: Block[] = [];
  const links: (string | undefined)[] = [];
  let block: Block | undefined;
  let depth = 0;
  let skipDepth = 0;

  const openTag = (tag: string, attributes: string) => {
    if (BLOCK_PREFIX[tag] !== undefined && !block) {
      block = { tag, text: '' };
    } else if (tag === 'code' && !block) {
      // Code outside a paragraph or a `pre`, such as an install command in its own box.
      block = { tag, text: '' };
    } else if (block && tag === 'a') {
      const href = attribute(attributes, 'href');
      // A link to a section of the same page says nothing without the page.
      const target = href?.startsWith('/') ? origin + href : href?.startsWith('#') ? undefined : href;
      links.push(target);
      block.text += target ? '[' : '';
    } else if (block && block.tag !== 'pre' && INLINE_MARK[tag]) {
      block.text += INLINE_MARK[tag];
    }
  };

  const closeTag = (tag: string) => {
    if (!block) {
      return;
    }
    if (tag === block.tag) {
      blocks.push(block);
      block = undefined;
    } else if (tag === 'a') {
      const target = links.pop();
      block.text += target ? `](${target})` : '';
    } else if (block.tag !== 'pre' && INLINE_MARK[tag]) {
      block.text += INLINE_MARK[tag];
    }
  };

  const onTag = (closing: boolean, tag: string, attributes: string) => {
    if (VOID.has(tag) || attributes.endsWith('/')) {
      if (tag === 'br' && block && skipDepth === 0) {
        block.text += block.tag === 'pre' ? '\n' : ' ';
      }
      return;
    }
    depth += closing ? -1 : 1;
    if (skipDepth > 0) {
      skipDepth += closing ? -1 : 1;
    } else if (!closing && SKIPPED.has(tag)) {
      skipDepth = 1;
    } else if (closing) {
      closeTag(tag);
    } else {
      openTag(tag, attributes);
    }
  };

  const token = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
  for (const [, slash, tag = '', attributes = '', text] of source.matchAll(token)) {
    if (text !== undefined) {
      if (block && skipDepth === 0) {
        block.text += decode(text);
      }
      continue;
    }
    onTag(slash === '/', tag.toLowerCase(), attributes);
    if (depth === 0) {
      break;
    }
  }
  return joinBlocks(blocks);
};
