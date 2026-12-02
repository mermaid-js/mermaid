---
description: 'Describe system behavior with UML actors, use cases, system boundaries, and include/extend relationships.'
---

# Use case diagrams (12.0.0+)

```warning
Use case diagrams are in beta. Diagrams start with the `usecase-beta` keyword, and the syntax may still change in a backwards-incompatible way before it is declared stable.
```

Use case diagrams show how actors interact with a system and its use cases. Start a diagram with the `usecase-beta` keyword. Put each statement on its own physical line.

In UML prose, **use case** is two words. Mermaid's exact syntax keyword is the single token `usecase-beta`; this page uses the two-word form everywhere else.

```mermaid-example
usecase-beta
direction LR
actor Customer("Customer")
systemBoundary "Order system"
  Checkout("Place order")
end
Customer --> Checkout
```

Use `direction` with `TD`, `TB`, `BT`, `LR`, or `RL` to choose the layout direction.

## Default theme, look and layout (v12.0.0+)

Use case diagrams use the `redux-color` theme and the `neo` look by default, and are laid out by [ELK](https://www.eclipse.org/elk/) rather than Dagre. Not every diagram type
does — see [Per-diagram defaults](../config/theming.md#per-diagram-defaults) for the list and
for the order in which Mermaid decides.

For deterministic row and column placement, use the [grid layout](/syntax/grid-layout.html).

The same diagram, drawn both ways:

### With the defaults

```mermaid-example
usecase-beta
direction LR
actor Customer
actor Support
systemBoundary Storefront
  Browse("Browse catalogue")
  Checkout("Checkout")
end
systemBoundary Fulfilment
  Track("Track delivery")
end
Customer --> Browse
Customer --> Checkout
Customer --> Track
Support --> Track
Checkout ..> : include Browse
```

### The previous appearance

Both are only defaults, so anything you set yourself wins. Naming the previous theme and look
in a diagram's front matter draws it the way Mermaid did before:

```mermaid-example
---
config:
  theme: default
  look: classic
  layout: dagre
---
usecase-beta
direction LR
actor Customer
actor Support
systemBoundary Storefront
  Browse("Browse catalogue")
  Checkout("Checkout")
end
systemBoundary Fulfilment
  Track("Track delivery")
end
Customer --> Browse
Customer --> Checkout
Customer --> Track
Support --> Track
Checkout ..> : include Browse
```

Passing the same three keys to `mermaid.initialize()` does it for every diagram on the page,
and scoping the theme and look to one diagram type — `mermaid.initialize({ layout: 'dagre', usecase: { theme: 'default', look: 'classic' } })` —
does it for that type alone. `layout` is a top-level option, so it applies to every diagram.

## Actors and use cases

Actor and use case identifiers match `[A-Za-z0-9_]+`, so they may start with a digit — `1`, `1mg`, and `3rd` are all valid. Identifiers are diagram-wide and are shared by actors, use cases, boundaries, JSON nodes, and explicit edges.

A bare actor uses its identifier as its label. An actor can also have an explicit identifier and display label. Use cases use parentheses for an ellipse and square brackets for a rectangle.

```mermaid-example
usecase-beta
Customer --> Login
actor Customer
actor Admin("Main administrator")
Login("Sign in")
Report[Generate report]
"Reset password"
Admin --> Report
```

`Login("Sign in")` has the stable identifier `Login` and the display label `Sign in`. A quoted declaration such as `"Reset password"` gets a deterministic identifier by replacing each non-word character with `_`. Use an explicit identifier when other statements need a readable, stable reference.

A relationship endpoint can appear before its declaration. Final declaration order does not affect the resolved kind, shape, or label. An endpoint that has no explicit declaration becomes an ellipse use case. Actors are never inferred from their position in a relationship and require an `actor` declaration somewhere in the diagram.

### Actor variants

Actors support four variants. The normal stick actor is the default. Set `type` to `hollow` or `awesome` for the other built-in variants. Set `icon` to an icon name for an icon actor.

```mermaid-example
usecase-beta
actor Normal("Normal actor")
actor Hollow("Hollow actor")@{ type: hollow }
actor Awesome("Awesome actor")@{ type: awesome }
actor Icon("Registered icon")@{ icon: "fa:user" }
actor Fallback("Missing icon fallback")@{ icon: "not-registered:user" }
Normal --> Manage
Hollow --> Manage
Awesome --> Manage
Icon --> Manage
Fallback --> Manage
```

Icon actors use Mermaid's icon registry. [Register the required icon pack](../config/icons.md) before using an icon name from that pack. If an icon is not available, Mermaid renders the standard unknown-icon fallback instead of failing the diagram.

Actor metadata accepts only `type`, `icon`, and `business`. An icon cannot be combined with a non-normal `type` or with `business: true`.

### Business elements and stereotypes

Set `business: true` to add the conventional business slash to a normal or hollow actor or to an ellipse use case. Rectangular use cases, awesome actors, and icon actors cannot be business elements.

An actor or use case can have one visible stereotype. Put `<<...>>` after metadata and before a `:::` class suffix. The stereotype keeps its case and appears above the main label.

```mermaid-example
usecase-beta
actor SalesAgent("Sales agent")@{ business: true } <<Employee>>
actor Broker@{ type: hollow, business: true }
Quote("Prepare quote")@{ business: true } <<Core>>
Archive[Archive quote] <<Record>>
SalesAgent --> Quote
Broker --> Quote
Quote --> Archive
```

Stereotypes provide visible semantics but do not create CSS classes or automatic stereotype selectors. Use classes or direct styles to control their appearance.

## Labels

Labels can be unquoted text inside parentheses or brackets, a single-line plain string, or a Mermaid Markdown string. The same forms apply to actor labels, use case labels, boundary titles, relationship labels, and notes.

An unquoted label is taken literally from the source, so it can hold digits, Markdown markers, punctuation, and non-ASCII characters. It has to stay on one physical line, and leading and trailing spaces are dropped. Only what the syntax already reserves stays out: the delimiters `(`, `)`, `[`, `]`, `{`, and `}`, the quote characters `"` and `'`, and the sequences `--`, `-->`, `<--`, `--o`, `--x`, `--|>`, `..>`, `:::`, `@{`, and `<<`. A lone `-`, `.`, `:`, `@`, `<`, or `>` is ordinary text. Quote the label when a reserved character has to appear in it.

```mermaid-example
usecase-beta
actor Analyst(*Analyst*)
Literal(**Literal markers**)
Priced[Costs 19.95 EUR — VAT included!]
Analyst -- files R&D report --> Literal
Analyst --> Priced
```

Plain strings remain plain text. Markdown markers in a plain string are displayed literally. Mermaid Markdown strings use an outer pair of double quotes and an inner pair of backticks. Markdown strings can contain physical newlines.

```mermaid-example
usecase-beta
actor Reviewer("`*Reviewer*`")
Literal("**Literal markers**")
Formatted("`**Formatted label**
with a physical line break`")
Quoted("Show #quot;quoted#quot; text")
Reviewer -- "`opens **form**`" --> Formatted
Reviewer --> Literal
Reviewer --> Quoted
```

Use Mermaid entity codes when a reserved character must appear in a label. Common codes include `#quot;`, `#39;`, `#40;`, `#41;`, `#91;`, `#93;`, and `#96;`. Plain strings do not process backslash escapes. For example, `"First\nSecond"` displays the backslash and `n`; use a physical newline inside a Markdown string for multiline content.

## Lines and comments

Each statement occupies one physical line unless it contains a Markdown string, multiline metadata block, JSON object, accessibility description block, or system boundary block. The final statement does not need a trailing newline.

After optional indentation, `%%` starts a whole-line comment. Blank lines and comments retain their source order in the public AST.

```mermaid-example
usecase-beta
%% Actors are declared explicitly.
actor User

%% Each relationship is a separate statement.
User --> Login
Login --> Dashboard
```

`%%` inside a string is label data. `//` and `#` are not comments. A semicolon is not a statement separator. Any token after a complete statement on the same physical line is an error.

## System boundaries

A `systemBoundary` block groups actor and use case declarations. Give the boundary a short identifier followed by an optional display title, then optional metadata and classes. The suffixes are ordered `systemBoundary <id><title>@{ … }:::<classes>`, the same order actors and use cases use.

```mermaid-example
usecase-beta
systemBoundary sb1["Payment service"]@{ type: package }:::system
  actor Clerk("Payment clerk")
  Authorize("Authorize payment")
  Receipt[Create receipt]
end
Clerk --> Authorize
Authorize --> Receipt
classDef system stroke:#4b4b7a
```

Titles accept the same label forms as use cases — unquoted text, a plain string, or a Markdown string — inside either `[…]` or `(…)`. Unlike a use case, the bracket form does not select a shape: boundary geometry comes from the `type` metadata only.

A boundary declared with a quoted title and no identifier gets a deterministic one instead. Below, the title `Payment service` produces the identifier `Payment_service`, which the separate metadata statement then targets.

```mermaid-example
usecase-beta
systemBoundary "Payment service"
  actor Clerk("Payment clerk")
  Authorize("Authorize payment")
end
Payment_service@{ type: package }
Clerk --> Authorize
```

The default boundary type is `rect`. Set `type: package`, inline or in a later metadata statement, to render a package title tab. A later statement overrides inline metadata for the same key. Boundary IDs are diagram-wide, while their titles are display labels.

Boundaries are one level deep. Their contents can contain only actor and use case declarations, blank lines, and `%%` comments. Relationships, notes, JSON nodes, direction statements, class and style statements, boundary metadata, and nested boundaries remain at the top level. An actor or use case can belong to at most one boundary. Contained elements can be referenced by top-level relationships, notes, classes, and styles.

## Relationships

### Associations

Seven solid association operators are supported. The marker direction and type are preserved.

```mermaid-example
usecase-beta
actor User
actor Support
Start
Finish
User --> Start
Start <-- Support
Start -- Finish
User --o Start
Start o-- Support
User --x Finish
Finish x-- Support
```

Solid associations can have a label. A label containing `include` or `extend` is still an ordinary association.

```mermaid-example
usecase-beta
actor User
Login
User -- "include account details" --> Login
```

JSON nodes can use only point, reversed-point, or markerless solid associations. Circle, cross, include, extend, and generalization relationships cannot connect to JSON nodes.

### Include, extend, and generalization

Use explicit operators for UML relationship semantics.

```mermaid-example
usecase-beta
actor Admin
actor Person
Checkout
Payment
ApplyCoupon
Admin --|> Person
Checkout ..> : include Payment
ApplyCoupon ..> : extend Checkout
ApplyCoupon --|> Checkout
```

Include and extend relationships display the UML labels `«include»` and `«extend»`. The input syntax remains `..> : include` and `..> : extend`.

For include, the source use case includes the target use case. For extend, the source use case extends the target base use case. Generalization points from the specialized actor or use case to the general actor or use case. Include and extend require use case endpoints. Generalization requires two actors or two use cases.

### Edge IDs, styles, animation, and length

Place an explicit edge ID followed by `@` immediately before an operator. Explicit edge IDs share the diagram-wide ID namespace and can be targeted by `class`, `style`, and metadata statements.

```mermaid-example
usecase-beta
actor Customer
Checkout
Payment
Customer opens@-- "starts checkout" ---> Checkout
Checkout payment@..> : include Payment
classDef emphasized stroke:#d33,stroke-width:3px
class opens,payment emphasized
style opens stroke:#06c,stroke-width:4px
opens@{ animation: fast }
payment@{ animate: false }
```

Anonymous edges receive internal IDs but cannot be styled or configured by ID. Use `animate: true` for the default speed, `animation: fast` or `animation: slow` to select a speed and enable animation, and `animate: false` to disable it.

Extra dashes request greater minimum layout length on point, reversed-point, and markerless solid associations. The two-dash form has `minlen = 1`; three dashes give `minlen = 2`, and each additional dash adds one. For example, `A --> B`, `A ---> B`, and `A ----> B` request progressively longer edges. In a labelled association, put the extra dashes on the right side of the label, as in `A -- "longer" ----> B`. Circle, cross, include, extend, and generalization operators have fixed length and reject extra dashes.

## Notes

A note attaches to one actor or use case. The target can be declared after the note. A note uses the shared note shape, a plain rectangle in the theme note colors, and is connected to its target by a dotted, markerless line.

A note is an ordinary node in the graph. The layout algorithm places it together with the actors and use cases, so a note has no fixed side relative to its target: its position follows the diagram direction and the rest of the layout, and adding a note can move the other elements.

```mermaid-example
usecase-beta
note for Login "`Requires an **active session**`"
note for User "Starts the workflow"
actor User
Login("Sign in")
User --> Login
```

Notes cannot target JSON nodes, boundaries, edges, or other notes. Notes do not have placement keywords, aliases, direct links, standalone forms, or multiple attachments.

## Links

A `click` statement (v<MERMAID_RELEASE_VERSION>+) turns one actor or use case into a link. The target can be declared after the `click`. Write the URL as a plain string in double or single quotes.

```mermaid-example
usecase-beta
actor Customer
Checkout("Place order")
Track("Track delivery")
Customer --> Checkout
Customer --> Track
click Checkout href "https://example.com/checkout"
click Track href "https://example.com/tracking" _blank
```

A link opens in the same tab or window by default. Add `_self`, `_blank`, `_parent`, or `_top` after the URL to choose a link target; any other value is an error. When one element has several `click` statements, the last one wins, link target included.

At the default `securityLevel: 'strict'` the URL is sanitized, so a `javascript:` URL does not survive, and the link target is not carried into the rendered diagram. Set `securityLevel: 'loose'` to keep the URL and the link target as written. Flowchart and class diagram links behave the same way.

`click` and `href` are reserved only inside this statement, so both remain valid identifiers elsewhere: `click --> href` is still an association between two elements.

Links cannot target boundaries, notes, JSON nodes, or edges. A `click` statement takes one target, has no tooltip, and cannot call a JavaScript callback.

## JSON tables

A top-level JSON declaration creates a table whose title is its identifier. Its body must be a strict JSON object.

```mermaid-example
usecase-beta
Inspect("Inspect payload")
json Payload@{
  "2": "second in source",
  "1": "first after 2",
  "enabled": true,
  "count": 3,
  "missing": null,
  "colors": ["Red", "Green"],
  "address": { "city": "Oslo" },
  "items": [{ "name": "Book" }],
  "emptyObject": {},
  "emptyArray": []
}:::data
Inspect --> Payload
classDef data stroke:#3572a5
style Payload stroke-width:2px
```

Object properties appear in source order, including integer-like keys. Arrays keep index order. Nested leaves use paths such as `address.city` and `items[0].name`. Empty objects and arrays get one row. If a JSON object repeats a property, the last value wins while the property's first source position is retained. Strings render without JSON quote marks; numbers, booleans, and `null` use JSON spelling.

JSON declarations must stay at the top level. Arrays and scalar values are not valid roots. JSON strings and table cells use the shared text sanitization path.

## Styling

Actors, use cases, boundaries, JSON nodes, and explicit edges support Mermaid classes and direct styles. Use `classDef` to define one or more classes, `class` to assign them, `style` for direct declarations, or `:::` on an actor, use case, boundary, or JSON declaration.

```mermaid-example
usecase-beta
actor Customer:::external
Checkout("Checkout"):::critical
systemBoundary Account
  Profile[Edit profile]
end
json Session@{ "active": true }:::data
Customer --> Checkout
Checkout --> Profile
Profile --> Session
classDef default stroke:#7f8ea3
classDef external,critical stroke-width:3px
class Customer,Checkout external,critical
class Account,Session data
style Checkout stroke:#c33,stroke-width:4px
style Account stroke:#536878
```

CSS declarations are comma-separated `property:value` items. Use `\,` for a literal comma in a value. Semicolons are rejected. Style precedence is theme variables, the `default` class, named classes in assignment order, then direct `style` declarations. Later declarations win per property within the same layer.

Backgrounds come from the active theme, so a hardcoded `fill` is tied to the theme you wrote it for. A `fill` on a boundary paints its body and, on a `package` boundary, its title tab, while the title text keeps the theme's title color. A light `fill` therefore hides the title in a dark theme, exactly as it does on a flowchart subgraph. Pair the `fill` with a `color` declaration when you set one, as in `classDef system fill:#f8f8ff,color:#333`.

Actor metadata is typed and is not a style map. `fillColor`, `strokeColor`, `strokeWidth`, and arbitrary actor metadata keys are errors. Use `classDef`, `class`, or `style` instead.

## Colors

Colour is keyed to the kind of element, not to the order elements are declared. Actors take
one colour, use cases another, and system boundaries a third, so the colour of an element
says what it is and does not change when you edit the diagram around it. Adding a use case
in the middle of a document leaves every other element exactly as it was, which keeps
diffs, documentation screenshots, and visual baselines stable.

Each role reads a pair of theme variables. A theme that sets none of them renders as it
always did, and you can override any of them through `themeVariables`.

| Theme variable          | Applies to                                |
| ----------------------- | ----------------------------------------- |
| `usecaseActorBkg`       | Actor glyph fill                          |
| `usecaseActorBorder`    | Actor glyph stroke                        |
| `usecaseBkg`            | Use case body fill                        |
| `usecaseBorder`         | Use case body stroke                      |
| `usecaseBoundaryBkg`    | System boundary fill, when not numbered   |
| `usecaseBoundaryBorder` | System boundary stroke, when not numbered |
| `usecaseIncludeLine`    | `include` relationship stroke             |
| `usecaseExtendLine`     | `extend` relationship stroke              |

`include` and `extend` are both dashed, which is hard to tell apart at small sizes, so the
colour themes give them separate hues as well.

System boundaries are the exception to the rule above: they are numbered rather than given
one shared colour. The first boundary in the document takes the first colour of the theme's
palette, the second takes the second, and so on, exactly as flowchart subgraphs are
numbered. For a container the number means something — it says which group an element
belongs to — and it stays put as long as the order of the boundaries does, so adding an
actor or a use case anywhere leaves it alone. `usecaseBoundaryBkg` and
`usecaseBoundaryBorder` are the fallback for themes that carry no palette to number with.

```mermaid-example
---
config:
  theme: redux-color
---
usecase-beta
direction LR
actor Customer
systemBoundary Catalogue
  Browse("Browse catalogue")
end
systemBoundary Payment
  Checkout("Checkout")
end
Customer --> Browse
Browse --> Checkout
Checkout ..> : include Browse
```

### Per-element colour rotation

Set `colorScheme: rotate` to extend the numbering from the boundaries to the actors and use
cases as well, so every element takes its own slot from the theme's categorical palette, the
way entity relationship and class diagrams are coloured. Actors and use cases share one
cycle, with the actors numbered first and the use cases after them, each in declaration
order. An `actor A`, `usecase U`, `actor B` written in that order is therefore numbered A,
B, U rather than A, U, B. This buys per-element variety at the cost of the stability
described above: inserting an element shifts the colour of every later element of its own
kind, and inserting an actor shifts the use cases too. Boundaries keep their own numbering
either way. Only the colour themes (`redux-color` and `redux-dark-color`) carry a palette,
so on any other theme the two settings render identically.

```mermaid-example
---
config:
  theme: redux-color
  usecase:
    colorScheme: rotate
---
usecase-beta
direction LR
actor Customer
actor Auditor
Browse("Browse catalogue")
Checkout("Checkout")
Customer --> Browse
Browse --> Checkout
Auditor --> Checkout
```

`classDef` and `style` override both schemes, so per-element semantic colour stays
available whichever one is active. See [Styling](#styling).

## Configuration

Use case diagrams accept these diagram configuration keys:

| Key                 | Default                   | Purpose                                       |
| ------------------- | ------------------------- | --------------------------------------------- |
| `actorFontSize`     | `14`                      | Actor label font size                         |
| `actorFontFamily`   | `"Open Sans", sans-serif` | Actor label font family                       |
| `actorFontWeight`   | `normal`                  | Actor label font weight                       |
| `usecaseFontSize`   | `12`                      | Use case label font size                      |
| `usecaseFontFamily` | `"Open Sans", sans-serif` | Use case label font family                    |
| `usecaseFontWeight` | `normal`                  | Use case label font weight                    |
| `nodeSpacing`       | `50`                      | Spacing between nodes on the same level       |
| `rankSpacing`       | `50`                      | Spacing between layout ranks                  |
| `diagramPadding`    | `20`                      | Padding around the diagram                    |
| `colorScheme`       | `role`                    | How the diagram takes colour from the theme   |
| `useMaxWidth`       | `true`                    | Whether the SVG scales to the available width |

```mermaid-example
---
config:
  usecase:
    actorFontSize: 16
    actorFontFamily: Arial
    actorFontWeight: bold
    usecaseFontSize: 14
    usecaseFontFamily: Georgia
    usecaseFontWeight: normal
    nodeSpacing: 60
    rankSpacing: 70
    diagramPadding: 24
    colorScheme: role
    useMaxWidth: false
---
usecase-beta
direction LR
actor Customer
Browse("Browse catalog")
Customer --> Browse
```

Classes and direct styles override theme and diagram font configuration for the properties they set. See [Mermaid configuration](../config/configuration.md) for global initialization and frontmatter configuration.

## Accessibility

Use `accTitle` and `accDescr` to give the diagram an accessible title and description. `accDescr` accepts a single-line value after `:` or a multiline block.

```mermaid-example
usecase-beta
accTitle: Account access use cases
accDescr {
  A customer signs in and can reset a password.
  The diagram names the actor, use cases, and associations.
}
actor Customer
SignIn("Sign in")
Reset("Reset password")
Customer --> SignIn
Customer --> Reset
```

Rendered actors, use cases, boundaries, notes, JSON tables, and relationships include semantic accessible names. Actor variants, business roles, stereotypes, and relationship types are included in those names. See [Accessibility](../config/accessibility.md) for the diagram title and description syntax.

## Complete example

Features can be combined in one diagram. This example uses accessibility metadata, actor variants, a package boundary, stereotypes, classes, a JSON table, a note, a labelled long association, an include relationship, an animated edge, and a directly styled edge.

```mermaid-example
usecase-beta
direction LR
accTitle: Online ordering use cases
accDescr {
  A customer places an order through the storefront.
  Staff review the order and inspect its data.
}
actor Customer("Customer")
actor Staff("Order staff")@{ type: hollow, business: true } <<Employee>>
systemBoundary ordering["Ordering System"]@{ type: package }:::system
  Browse("Browse products")
  Checkout("Checkout") <<Core>>:::critical
  Payment("Process payment")
  Review[Review order]
end
json OrderData@{
  "status": "pending",
  "items": [{ "name": "Book", "quantity": 1 }],
  "total": 29.95
}:::data
note for Checkout "`Validates the **cart** before payment`"
Customer starts@-- "places order" ---> Checkout
Customer --> Browse
Checkout pays@..> : include Payment
Staff --> Review
Review --> OrderData
classDef system stroke:#c8a02a,stroke-width:2px
classDef critical stroke:#c33,stroke-width:3px
classDef data stroke:#3572a5
starts@{ animation: fast }
style pays stroke:#6b46c1,stroke-width:2px
```

## Migrating from PlantUML

A PlantUML use case diagram needs these changes before it renders as Mermaid:

- Put one statement on each physical line. A second statement on the same line is a parse error.
- Undeclared relationship endpoints become ellipse use cases. Declare every actor with `actor ID` somewhere in the document because source position does not imply an actor.
- An association label containing `include` or `extend` remains an association. Use `..> : include` or `..> : extend` for UML include and extend semantics.
- Replace actor `fillColor`, `strokeColor`, `strokeWidth`, and other arbitrary metadata with `classDef`, `class`, or `style`.
- Replace a `[[url]]` link on an actor or use case with a separate `click ID href "url"` statement, as described under [Links](#links).
- Replace these constructs, which are outside the grammar and raise a parse error: separators and titled separators, `as` aliases, colon actors, standalone `package` and `rectangle` blocks, `skinparam`, `<style>` blocks, `allowmixing`, left, right, up, or down link hints, note placement keywords, standalone notes, multi-target notes, and `newpage`. Style the diagram with `classDef`, `class`, `style`, and `:::` instead, as described under [Styling](#styling).
- Rewrite backslash escapes and plain `\n` multiline text. They parse, so no error points at them. See [Constructs that parse but mean something else](#constructs-that-parse-but-mean-something-else).

### Constructs that parse but mean something else

Unsupported syntax raises a parse error, with two exceptions. These parse without an error and render differently from PlantUML:

- `A("Line1\nLine2")` keeps the backslash and the `n` as literal text on a single line. Use a Markdown string containing a physical newline for a real line break.
- `A("Paren \( x")` keeps the backslash as literal text, because a backslash never escapes the character after it. Write the character directly inside a quoted or Markdown string, or use an entity code such as `#40;` and `#41;`.

```mermaid-example
usecase-beta
actor Customer
Reset("`Reset
password`")
Refund("Refund #40;partial#41;")
Customer --> Reset
Customer --> Refund
```

<!--- cspell:ignore markerless newpage skinparam allowmixing --->
