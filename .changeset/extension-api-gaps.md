---
'@mermaid-js/plugin-html-labels': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-architecture': patch
'@mermaid-js/diagram-block': patch
'@mermaid-js/diagram-c4': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-eventmodeling': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-ishikawa': patch
'@mermaid-js/diagram-kanban': patch
'@mermaid-js/diagram-mindmap': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/core': patch
'mermaid': patch
---

feat: v12's label classes on HTML labels across node/edge/group diagrams, and a pointer to the plugin. With `@mermaid-js/plugin-html-labels` registered, label wrappers in flowchart, class, state, ER, requirement, architecture, agentflow, block, C4, usecase, mindmap, kanban, ishikawa and eventmodeling carry v12's `nodeLabel` or `edgeLabel` class. Without the plugin, the warning for a v12 `htmlLabels` key now names the package to register. For plugin authors: a whole-label provider gets `request.role` (`node`, `edge` or `group`, when the diagram says); `@mermaid-js/core/svg/testing` has `hostileLabelSources()`; and `v13/docs/extension-plugins.md` is a guide to writing an extension.
