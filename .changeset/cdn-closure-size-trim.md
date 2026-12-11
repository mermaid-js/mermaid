---
'@mermaid-js/mermaid-base': patch
---

Move ASCII and embedded-block draw adapters into their lazy chunks and deduplicate internal helpers so the CDN ESM static closure stays within the core size budget.
