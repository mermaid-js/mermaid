---
'@mermaid-js/diagram-class': patch
---

Warn when a class diagram's link names a class that is not declared above it, or a callback names a class that is not in the diagram, instead of silently ignoring it. A callback on a comma-separated list of classes now runs on each of them. Without the interactions plugin, a callback written above its class now gets the same warning as one below it.
