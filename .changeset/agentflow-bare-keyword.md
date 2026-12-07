---
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/shared': patch
---

fix: a diagram that starts with `agentflow` is an agentflow, with its direction kept, as in v12 from 12.4.0 on; `agentflow-beta` keeps working as its alias, and `agentflow` stays an ordinary node id after the header. Ported from mermaid-js/mermaid#8834 by Knut Bot (knsv-bot) (mermaid-js/mermaid-v13#1640).
