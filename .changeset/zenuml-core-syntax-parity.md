---
'@mermaid-js/diagram-zenuml': patch
---

ZenUML now reads the forms `@zenuml/core` draws: several participants on one line, emoji participants and `[name]` shortcodes, bare self calls (`doWork {`), call chains, async messages from the active participant, a `ref` titled by its first argument, `name = new Type()` as a `name:Type` lifeline, assignment returns, and a bare `title` line. A line still being typed draws what came before it, with a `ZENUML_INCOMPLETE` warning, instead of failing the diagram.
