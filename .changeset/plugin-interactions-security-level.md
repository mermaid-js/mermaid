---
'@mermaid-js/plugin-interactions': patch
---

feat: read resolved `ctx.securityLevel === 'loose'` directly and gate sequence actor menus on `securityLevel: 'loose'` alongside click callbacks, emitting `MENU_IGNORED` outside `loose` while keeping static links and tooltips working under `strict` (D854, amending D554).
