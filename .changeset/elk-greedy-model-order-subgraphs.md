---
'@mermaid-js/layout-elk': patch
---

fix: omit `GREEDY_MODEL_ORDER` cycle breaking on ELK groups laid out with their parent so flowcharts with cyclic subgraphs do not crash under `elk.preset: 'modelOrder'` or `elk.cycleBreakingStrategy: 'GREEDY_MODEL_ORDER'` (#8868)
