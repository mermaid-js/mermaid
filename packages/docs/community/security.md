---
description: 'How to report security vulnerabilities in Mermaid, best practices for safely rendering diagrams, and how Mermaid keeps its output safe.'
---

# Security

The Mermaid team takes the security of Mermaid and the applications that use Mermaid seriously. This page describes how to report any vulnerabilities you may find, and lists best practices to minimize the risk of introducing a vulnerability.

## Reporting vulnerabilities

To report a vulnerability, please e-mail <security@mermaid.live> with a description of the issue, the steps you took to create the issue, affected versions, and if known, mitigations for the issue.

We aim to reply within three working days, probably much sooner.

You should expect a close collaboration as we work to resolve the issue you have reported. Please reach out to <security@mermaid.live> again if you do not receive prompt attention and regular updates.

You may also reach out to the team via our public Discord chat channels; however, please make sure to e-mail <security@mermaid.live> when reporting an issue, and avoid revealing information about vulnerabilities in public as that could put users at risk.

## Best practices

Keep current with the latest Mermaid releases. We regularly update Mermaid, and these updates may fix security defects discovered in previous versions. Check the Mermaid release notes for security-related updates.

Keep your application’s dependencies up to date. Make sure you upgrade your package dependencies to keep the dependencies up to date. Avoid pinning to specific versions for your dependencies and, if you do, make sure you check periodically to see if your dependencies have had security updates, and update the pin accordingly.

## How Mermaid keeps its output safe

Mermaid builds every SVG through a writer that escapes each value it emits, so `mermaid.render()` returns a string that is safe to insert into a page without a sanitizer. The `dompurifyConfig` option of earlier versions has been removed, because there is no sanitizer to configure.

HTML in labels is available through the optional package `@mermaid-js/plugin-html-labels`. It passes every label through [DOMPurify](https://github.com/cure53/DOMPurify) before the label enters the page. That sanitizer cannot be turned off or configured.

## Threat Model

### Trusted input

| Input                                                       | Trusted |
| :---------------------------------------------------------- | :------ |
| Diagram text, including frontmatter and directives          | No      |
| `mermaid.initialize()` config, plugins, layouts, icon packs | Yes     |

### Vulnerabilities

Each of these is a vulnerability when it happens with `securityLevel: 'strict'` (the default) or `'stricter'`:

- **Script execution (XSS).** Diagram text runs JavaScript in the page that renders it or shows the SVG.
- **CSS injection.** Diagram text adds CSS that applies outside its own diagram.
- **Config escalation.** Diagram text changes a config key that only `mermaid.initialize()` may set, such as `securityLevel`.
- **External requests, `'stricter'` only.** Diagram text causes a request to a URL it supplies on another origin.

With `securityLevel: 'loose'` and `@mermaid-js/plugin-interactions`, diagram text can call JavaScript functions in the page. This is by design. Only use `'loose'` for diagrams you trust.

### Not vulnerabilities

#### Denial of service (DoS)

A diagram that is slow, hangs, or uses too much memory is a normal bug, not a vulnerability. Report it as a [GitHub issue](https://github.com/mermaid-js/mermaid/issues).

The `limits` config is not a security boundary. If DoS is a risk for you, [render in a Web Worker with a timeout](../config/web-worker.md). In a browser, a slow diagram usually only affects the tab that renders it.

A web worker has no DOM. Where the worker has `OffscreenCanvas`, Mermaid measures text with it by default. Where it has not, and always under `deterministic: true`, Mermaid measures with its built-in font tables. Either way, sizes can differ from a render in the page. With font tables and a `redux` theme the difference can be large enough for text to overflow its box, unless you pass the Recursive table: see [Fonts](../config/fonts.md). See also the warning at the top of [Rendering in a Web Worker](../config/web-worker.md).

#### Page CSS classes

Diagram text can set CSS classes on its own elements. If the page's CSS styles those classes, the styles apply. For example, with Tailwind, `fixed inset-0 z-50 bg-white` on an HTML label can cover the page.

If this is a risk for you, show the SVG in an image, which the page's CSS cannot reach: `<img src="data:image/svg+xml,...">`. Links in the diagram are then not clickable.

#### Data leaks and SSRF, unless under `securityLevel: 'stricter'`

A diagram can make whatever displays it request an external URL, for example an image. In a browser this leaks the viewer's IP address. In a server-side renderer it is server-side request forgery (SSRF).

`'strict'` and `'loose'` do not prevent this. Only `securityLevel: 'stricter'` refuses external URLs. It still allows relative URLs, which request from the embedding page's origin.
