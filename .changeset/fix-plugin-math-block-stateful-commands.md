---
'@mermaid-js/plugin-math': patch
---

fix: refuse stateful TeX commands `\DeclareMathOperator`, `\DeclareMathOperator*`, `\definecolor`, and `\newcolumntype` with `MATH_ERROR` so one render cannot mutate MathJax state for later renders.
