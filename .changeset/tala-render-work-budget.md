---
'@mermaid-js/layout-tala': patch
---

feat: bound `layout: tala` renders with a shared deterministic render-wide work budget (200M units) that falls back cleanly to `layered` with `TALA_WORK_LIMIT` instead of freezing on dense cyclic or nested graphs (D851, #1517).
