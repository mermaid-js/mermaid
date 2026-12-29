# State errors

## missing header

```mermaid
A --> B
```

```text
Error at line 1, column 1: Expected `stateDiagram` or `stateDiagram-v2`, got `A`.
1 | A --> B
  | ^
Expected: `stateDiagram` or `stateDiagram-v2`
```

## dangling arrow

```mermaid
stateDiagram-v2
  A -->
```

```text
Error at line 2, column 8: Expected a state such as `A` or `[*]`, got a line break.
2 |   A -->
  |        ^
Expected: a state such as `A` or `[*]`
```

## arrow without a source

```mermaid
stateDiagram-v2
  --> B
```

```text
Error at line 2, column 3: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `-->`; a transition starts at a state, e.g. `A --> B`.
2 |   --> B
  |   ^^^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## single-dash arrow

```mermaid
stateDiagram-v2
  A -> B
```

```text
Error at line 2, column 5: Unexpected character `-`; a transition is written `A --> B`.
2 |   A -> B
  |     ^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## description without a state

```mermaid
stateDiagram-v2
  : waiting
```

```text
Error at line 2, column 3: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `: waiting`; a description follows a state id, e.g. `A : waiting`.
2 |   : waiting
  |   ^^^^^^^^^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## multi-word state name

```mermaid
stateDiagram-v2
  state Big State {
    A
  }
```

```text
Error at line 2, column 9: A state name must be a single word, got `Big State`: write `state "Big State" as Big_State {` to show the words.
2 |   state Big State {
  |         ^^^^^^^^^
```

## described state without as

```mermaid
stateDiagram-v2
  state "Waiting for input"
  A
```

```text
Error at line 2, column 27: Expected `as` and a state id, got the end of the line; write it as `state "<description>" as <id>`.
2 |   state "Waiting for input"
  |                           ^
Expected: `as` and a state id
```

## unclosed composite

```mermaid
stateDiagram-v2
  state Outer {
    A --> B
```

```text
Error at line 2, column 15: Unclosed composite state: the `{` of `Outer` has no closing `}`. Add `}` after its last statement.
2 |   state Outer {
  |               ^
Expected: `}`
Note at line 3, column 12: The text ends here.
3 |     A --> B
  |            ^
```

## brace after a plain id

```mermaid
stateDiagram-v2
  Outer {
    A
  }
```

```text
Error at line 2, column 9: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `{`; a composite state is written `state <id> {`.
2 |   Outer {
  |         ^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text

Error at line 4, column 3: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `}`.
4 |   }
  |   ^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## classDef default

```mermaid
stateDiagram-v2
  classDef default fill:#f96
```

```text
Error at line 2, column 12: `classDef default` is not supported in state diagrams: give the class another name and apply it with `class`.
2 |   classDef default fill:#f96
  |            ^^^^^^^
```

## style without ids

```mermaid
stateDiagram-v2
  style "A" fill:red
```

```text
Error at line 2, column 9: Unexpected character `"`; write it as `style <state ids> <styles>`, e.g. `style A fill:#f96`.
2 |   style "A" fill:red
  |         ^
Expected: state ids such as `A,B`
```

## class without ids

```mermaid
stateDiagram-v2
  class "A" hot
```

```text
Error at line 2, column 9: Unexpected character `"`; write it as `class <state ids> <class name>`, e.g. `class A,B hot`.
2 |   class "A" hot
  |         ^
Expected: state ids such as `A,B`
```

## note without a side

```mermaid
stateDiagram-v2
  note A : hi
```

```text
Error at line 2, column 8: Unexpected character `A`; write it as `note left of <state> : <text>`, or `note right of <state>`, the text on the lines after it, then `end note`.
2 |   note A : hi
  |        ^
Expected: `left of` or `right of`, note text
```

## note with no end note

```mermaid
stateDiagram-v2
  note left of A
    some text
```

```text
Error at line 2, column 3: Unclosed note: the note on `A` has no text. Write it after `:` on the same line, or on the lines after it and end it with `end note`.
2 |   note left of A
  |   ^^^^
Note at line 2, column 17: The text ends here.
2 |   note left of A
  |                 ^
```

## scale without width

```mermaid
stateDiagram-v2
  scale 300
  A
```

```text
Error at line 2, column 12: Unexpected line break; write it as `scale <number> width`.
2 |   scale 300
  |            ^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## click without a url

```mermaid
stateDiagram-v2
  A
  click A
```

```text
Error at line 3, column 10: Expected a quoted string, got a line break; write it as `click <state> "<url>" "<tooltip>"` or `click <state> href "<url>"`.
3 |   click A
  |          ^
Expected: a quoted string
```

## click with text after it

```mermaid
stateDiagram-v2
  A
  click A "https://example.com" "tip" B
```

```text
Error at line 3, column 39: Expected a line break, got `B`; write it as `click <state> "<url>" "<tooltip>"` or `click <state> href "<url>"`.
3 |   click A "https://example.com" "tip" B
  |                                       ^
Expected: a line break
```

## stray quoted string

```mermaid
stateDiagram-v2
  "A" --> B
```

```text
Error at line 2, column 3: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `"A"`; quoted text is a description, e.g. `state "Waiting" as W`.
2 |   "A" --> B
  |   ^^^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## default as a statement

```mermaid
stateDiagram-v2
  default --> A
```

```text
Error at line 2, column 3: Expected a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break or the end of the text, got `default`; `default` is a keyword: use another state id.
2 |   default --> A
  |   ^^^^^^^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text
```

## composite with two descriptions

```mermaid
stateDiagram-v2
  state "One" as X {
    A
  }
  X : Two
```

```text
Error at line 2, column 3: A composite state takes one description, and `X` has 2: remove the extra ones.
2 |   state "One" as X {
  |   ^^^^^^^^^^^^^^^^^^
```

## three mistakes

```mermaid
stateDiagram-v2
  A -> B
  state c d {
  }
  E -->
  F --> G
```

```text
Error at line 2, column 5: Unexpected character `-`; a transition is written `A --> B`.
2 |   A -> B
  |     ^
Expected: a state such as `A` or `[*]`, a statement such as `state`, `note`, `classDef`, `class` or `style`, a line break, the end of the text

Error at line 3, column 9: A state name must be a single word, got `c d`: write `state "c d" as c_d {` to show the words.
3 |   state c d {
  |         ^^^

Error at line 5, column 8: Expected a state such as `A` or `[*]`, got a line break.
5 |   E -->
  |        ^
Expected: a state such as `A` or `[*]`
```
