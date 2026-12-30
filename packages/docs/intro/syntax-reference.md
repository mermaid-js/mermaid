---
title: Syntax Basics
description: 'Diagram headers, comments, quoting special characters, Markdown labels, YAML frontmatter, and accessibility.'
outline: 'deep'
---

# Syntax Basics

Every diagram has an optional **YAML frontmatter** block, a **diagram header keyword** on the first non-comment line, and statements.

## Headers & Comments

Lines starting with `%%` are ignored:

```mermaid-example
%% Entity-relationship diagram
erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE-ITEM : contains
```

## Quoting Special Characters

Wrap a label in double quotes `"…"` whenever it contains reserved words or shape delimiters:

| Case | Fix |
| :--- | :--- |
| Lowercase `end` label (closes `subgraph` / `sequence` blocks) | `A["end"]` or `A[End]` |
| Shape brackets/braces inside text (`[ ]`, `( )`, `{ }`) | `A["fn(x) -> [y]"]` |
| Braces in a comment (`%%{ … }%%` parses as a directive) | Keep `{` off `%%` openers |

## Markdown & Line Breaks

Wrap text in **backticks inside quotes** (`` "`…`" ``) for Markdown (`**bold**`, `*italic*`, word wrap), or use `\n` for line breaks (set `markdownAlwaysOn: true` in config to parse all labels as Markdown). For full rules on supported HTML tags, native images, and inline links, see **[Common Label Handling](./common-label-handling.md)**:

```mermaid-example
flowchart LR
    A["`**Bold** and *italic*`"] --> B["Line 1\nLine 2"]
```

## Frontmatter Config (`---`)

Place a YAML block at the top of any diagram to set `title` and per-diagram `config:` options (`theme`, `layout`, spacing, curves):

```mermaid-example
---
title: Order Pipeline
config:
  theme: neutral
  flowchart:
    curve: monotoneX
---
flowchart LR
    Cart --> Validate --> Charge --> Ship
```

To join two non-empty lines of a double-quoted YAML title without a space, end the first line with a single `\`. Write `\\` to keep a literal backslash followed by the usual space between lines.

*(For hand-drawn sketches, register `@mermaid-js/plugin-hand-drawn` and set `handDrawn: true`. For `layout: elk` or `layout: tidy-tree`, see **[Plugins & Layouts](../config/plugins.md#layouts)**.)*

## Accessibility (`accTitle` & `accDescr`) {#accessibility}

Mermaid sets `aria-roledescription` on every `<svg>` automatically. Add `accTitle` and `accDescr` inside a diagram to emit `<title>` and `<desc>` wired via `aria-labelledby` and `aria-describedby`:

```mermaid-example
flowchart LR
    accTitle: Deployment pipeline
    accDescr {
      Builds on commit, runs tests, and deploys to production.
    }
    Commit --> Test --> Deploy
```

Single-line descriptions use a colon: `accDescr: Builds, tests, and deploys.`

`mindmap` and `ishikawa` diagrams have no `accTitle` or `accDescr`: those lines are read as diagram text.
