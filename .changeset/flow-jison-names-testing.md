---
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-agentflow': patch
---

perf: move test-only `JISON_NAMES` to the `./testing` entry so v12 jison terminal tables are tree-shaken out of production bundles (R-PERF-1).
