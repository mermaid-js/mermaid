/**
 * What a user and a page see of one diagram, the same way in v12 and v13. Sent to the browser as
 * source text (`page.evaluate`), so it may use only `window` and `document`, nothing from this
 * module's imports.
 *
 * The diagram is drawn as a v12 integration draws it: `initialize`, `render`, the svg into the
 * page, then `bindFunctions(el)`. Then every node is clicked, with link navigation cancelled so
 * the page stays, and the page reports what it holds.
 */

/** One scenario's input: the diagram and the `securityLevel` to set (`undefined`: not set). */
export interface ObserveArgs {
  readonly text: string;
  readonly securityLevel: string | undefined;
}

/** A link in the diagram: the text it wraps, where it goes, and its target. */
export interface SeenLink {
  readonly label: string;
  readonly href: string;
  readonly target: string | null;
}

/** What one side showed. Every field but `warnings` is compared between v12 and v13. */
export interface Observation {
  /** `svg`: drawn inline. `iframe`: drawn in a sandboxed frame (v12's `sandbox`). */
  readonly drawn: 'svg' | 'iframe' | 'error';
  readonly error?: string;
  /**
   * The links in the diagram, in label order. A refused link is not one: v12 keeps it as an
   * `<a>` to `about:blank` (or with no `href`), v13 draws no `<a>`; both lead nowhere.
   */
  readonly links: readonly SeenLink[];
  /** Each click callback that ran, with its arguments, in click order. */
  readonly calls: readonly (readonly string[])[];
  /**
   * HTML elements inside the labels, by tag name, sorted and without repeats. The wrappers each
   * version puts around every label (`div`, `span`, `p`) are left out: they are markup, not what
   * the diagram text asked for.
   */
  readonly labelTags: readonly string[];
  /** Whether script from the diagram text ran: a hostile label or link sets `window.pwned`. */
  readonly scriptRan: boolean;
  /** v13's warning codes, sorted (v12 returns none). Reported, not compared. */
  readonly warnings: readonly string[];
}

export async function observe({ text, securityLevel }: ObserveArgs): Promise<Observation> {
  const w = window as unknown as Record<string, unknown> & {
    mermaid: {
      initialize(c: Record<string, unknown>): void;
      render(
        id: string,
        text: string
      ): Promise<{
        svg: string;
        bindFunctions?: (el: Element) => void;
        warnings?: readonly { code: string }[];
      }>;
    };
  };
  const calls: string[][] = [];
  w.pwned = false;
  w.cb = (...args: unknown[]) => calls.push(['cb', ...args.map(String)]);
  w.fn = (...args: unknown[]) => calls.push(['fn', ...args.map(String)]);
  // Keep the page: a click that would follow a link is cancelled, after it has been seen.
  document.addEventListener(
    'click',
    (e) => {
      if ((e.target as Element | null)?.closest?.('a')) e.preventDefault();
    },
    true
  );
  w.mermaid.initialize(
    securityLevel === undefined ? { startOnLoad: false } : { startOnLoad: false, securityLevel }
  );
  const host = document.getElementById('host')!;
  let warnings: string[] = [];
  try {
    const result = await w.mermaid.render('diagram', text);
    host.innerHTML = result.svg;
    result.bindFunctions?.(host);
    warnings = [...new Set((result.warnings ?? []).map((x) => x.code))].sort();
  } catch (e) {
    return {
      drawn: 'error',
      error: String((e as Error).message ?? e).split('\n')[0],
      links: [],
      calls: [],
      labelTags: [],
      scriptRan: w.pwned === true,
      warnings,
    };
  }
  // Let images that fail to load fire their error handlers, and labels mount.
  await new Promise((r) => setTimeout(r, 300));
  if (host.querySelector('iframe')) {
    return {
      drawn: 'iframe',
      links: [],
      calls: [],
      labelTags: [],
      scriptRan: w.pwned === true,
      warnings,
    };
  }
  const svg = host.querySelector('svg')!;
  const links: SeenLink[] = [];
  for (const a of svg.querySelectorAll('a')) {
    const href = a.getAttribute('href') ?? a.getAttribute('xlink:href');
    if (href === null || href === 'about:blank') continue;
    const label = (a.textContent ?? '').replace(/\s+/g, ' ').trim();
    links.push({ label, href, target: a.getAttribute('target') });
  }
  links.sort((x, y) => x.label.localeCompare(y.label));
  for (const node of svg.querySelectorAll('g.node'))
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const labelTags = [
    ...new Set(
      [...svg.querySelectorAll('foreignObject *')]
        .filter((el) => el.namespaceURI === 'http://www.w3.org/1999/xhtml')
        .map((el) => el.localName)
        .filter((tag) => tag !== 'div' && tag !== 'span' && tag !== 'p')
    ),
  ].sort();
  return { drawn: 'svg', links, calls, labelTags, scriptRan: w.pwned === true, warnings };
}
