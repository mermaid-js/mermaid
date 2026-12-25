---
'@mermaid-js/shared': patch
---

fix: a comma inside a nested generic stays in that generic, so `Either~List~Foo~,Pojo~` draws `Either<List<Foo>,Pojo>` and `List~List~(int x, int y)~~` draws `List<List<(int x, int y)>>` (mermaid-js/mermaid#4937, mermaid-js/mermaid#6388)
