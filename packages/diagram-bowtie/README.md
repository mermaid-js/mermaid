# @mermaid-js/diagram-bowtie

A bounded Bowtie barrier-analysis diagram plugin for Mermaid v13. It parses typed
declarations and ordered paths, validates their structure, measures a layout and
renders SVG through `SvgWriter`. The source keyword is `bowtie-beta`.

This is a draft contribution for [proposal #8841](https://github.com/mermaid-js/mermaid/issues/8841).
It has not been accepted into a Mermaid release. This branch includes native
registry and editor integration. A host using the base API can also register the
plugin explicitly on the instance that renders the diagram:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { bowtie } from '@mermaid-js/diagram-bowtie';

await mermaid.registerPlugins([bowtie]);
const { svg } = await mermaid.render('notification-barriers', source);
```

The language facet is exported from `@mermaid-js/diagram-bowtie/language`. It has
source diagnostics, symbol definitions/references, rename support, statement
spans, generated token categories, keyword/identifier completion and hover text.

## Scope

The initial implementation supports one hazard context, one top event, one or
more threats and consequences, and independent paths with zero or more ordered
preventive or mitigative barriers. Every supplied declaration participates in the
diagram. Duplicate or missing IDs, wrong-side barriers, incomplete paths, repeated
path nodes, orphan declarations and sharing across paths are errors. Forward
references are accepted after the complete source has been read.

Shared barriers, alternative branches that reuse a threat or consequence,
general-purpose `node`/`edge` declarations, evidence/status attributes and numerical
risk calculations are outside this first port. The parser rejects unsupported
syntax rather than discarding it. This is narrower than the complete rcagent
v12 external extension and is not a drop-in replacement for its canonical views.

The output retains intrinsic dimensions, wraps labels using Mermaid's measurer,
uses theme variables and provides an accessible title and complete path reading
alternative. An authored `accDescr` replaces the automatic description. When
embedding a wide SVG, provide a focusable scrolling container instead of shrinking
the text. No control effectiveness, probability, causality or clinical conclusion
is inferred by drawing a path.

## Text output

The native registry lazily loads `@mermaid-js/diagram-bowtie/ascii` for
`{ format: 'ascii' }`. Both the `ascii` and `unicode` charsets use a typed node
inventory followed by the supplied paths. Each node is listed once with its
source ID and full label. Each path retains its own source AST key and the exact
ordered node IDs, including repeated references to the single top event.
The text does not add connections between paths or turn the hazard context into
a progression edge.

```js
import { createMermaid } from 'mermaid';

const textMermaid = createMermaid();
const result = await textMermaid.render('notification-text', source, {
  format: 'ascii',
  ascii: { charset: 'unicode', maxWidth: 80 },
});
```

For an explicitly registered base instance, import `ascii` from
`@mermaid-js/diagram-bowtie/ascii` and register `{ ...bowtie, ascii }` instead.
Native SVG loading does not import the text entry.

Labels wrap without truncation. A path that still exceeds `ascii.maxWidth` is
returned whole with `ASCII_TOO_WIDE`. Plain text reports omitted label emphasis
and accessibility metadata through the standard `ASCII_DROPPED` diagnostics;
`styled: true` preserves supported emphasis and semantic text roles in
`styledRows`. Reading the text still does not establish probability or control
effectiveness.

The notification example is pinned as
[ASCII text](../conformance/src/bowtie/fixtures/notification.ascii.txt) and
[Unicode text](../conformance/src/bowtie/fixtures/notification.unicode.txt).
Public API tests cover the existing Bowtie corpus, independent paths, narrow
output, full Unicode labels and prepared synchronous rendering.

## Origin and review boundaries

The provisional syntax and structural rules come from #8841 and the downstream
[rcagent Bowtie work](https://github.com/edithatogo/rcagent/tree/1d5ae969b39bbcce4831017b4251bc48814a74e2/packages/mermaid-investigation-diagrams).
This package supplies fresh v13 parser/layout/renderer code; it does not include
the downstream DOM adapter, Chevrotain dependency or clinical case schemas.

The package retains **Apache-2.0** and includes `LICENSE` and `THIRD_PARTY_NOTICES`.
The final upstream licence/attribution treatment remains for maintainer review;
this submission does not relicense any existing source or alter a licence gate.

The draft also needs the normal upstream full-toolchain checks, bundle checks
and browser visual review before it can be marked ready. Package tests, public API
tests, language-service goldens and editor agreement checks cover the bounded
implementation; they do not establish that every upstream gate has passed.
