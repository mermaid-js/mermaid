---
title: Configuration
description: 'Configuration precedence across initialize(), per-render overrides, YAML frontmatter, and legacy directives, plus locked integrator-only keys.'
outline: 'deep'
---

# Configuration

## Precedence (Lowest → Highest)

Later layers override earlier layers:

1. **Schema defaults** — Global defaults (see **[Configuration Reference](./schema-docs/config.md)**).
2. **Diagram-type defaults** — Per-diagram defaults (e.g., `mindmap` defaults to `layout: 'tree'`).
3. **`mermaid.initialize(config)`** — Application-wide snapshot.
4. **Per-call `{ config }`** — `mermaid.render(id, text, { config })` or `mermaid.mount(el, text, { config })`.
5. **YAML frontmatter (`config:`)** — Per-diagram settings at the top of diagram text.
6. **Legacy directives (`%%{init: { … }}%%`)** — Deprecated inline JSON overrides (still supported for v12 compatibility; prefer YAML frontmatter).

```js
import mermaid from 'mermaid';

// Site-wide:
mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'redux-color',
  limits: { maxSourceLength: 50_000, maxEdges: 1_000 },
});

// Single-render override:
const { svg } = await mermaid.render('preview', code, {
  config: { theme: 'dark', flowchart: { rankSpacing: 60 } },
});
```

## Locked Integrator-Only Keys

Diagram text (frontmatter and `%%{init}%%` directives) **cannot** modify security or runtime keys; attempts are ignored with a `CONFIG_SECURE_KEY` warning in `result.warnings`:

- `securityLevel`, `secure`, `linkSchemes`
- `limits` (`maxSourceLength`, `maxEdges`, `maxNodes`, `maxDepth`, `maxOutputLength`, `maxLayoutWork`)
- `cdnBase`, `startOnLoad`, `suppressErrorRendering`
- `deterministic`, `measurer`, `idPrefix`, `output`, `imageLabels`
- v12's top-level `maxTextSize` and `maxEdges`

`fontTables` is also for the integrator only: it holds metric tables, which only code can pass: in `initialize()`, or in the `config` of one `render()` call. In diagram text it is an unknown key (`CONFIG_UNKNOWN_KEY`).

See **[Configuration Reference](./schema-docs/config.md)** for every option and default.
