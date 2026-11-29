## JSON diagram

New in v13; v12 has no JSON diagram, so there is nothing to migrate (D793). `json` (or `json-beta`, which means the same) on a line of its own, then one strict RFC 8259 JSON value, draws the document as boxes of rows; the grammar is in [syntax/json.md](./syntax/json.md). The header is required: a text that starts with `{` is not detected as a JSON diagram.

What is drawn so far (spec #1519):

- A flat object is one box with a row per key: the key and the value in two aligned columns, strings without their quotes, numbers as written, and each value coloured by its type from the `json*` theme variables (D795). The front-matter `title` heads the box; without one it has no header.
- A nested object or array is a summary in its row (`{2 keys}`, `[3 items]`), with no box of its own yet.
- With `@mermaid-js/plugin-hand-drawn` registered, `look: handDrawn` sketches the boxes, header bands, separators, port dots and edges; the text stays plain (D800).
- `classDef`, `class` and `style` work as in flowchart, before or after the document. A path (`fruits[1]`, `address.city`, `["first name"]`, `$`) to an object or an array styles its box; one to a scalar or an empty value styles its row. `classDef default` styles every box, not the rows (D808). A path that names nothing is the warning `JSON_PATH_UNKNOWN` (#1525).
- Invalid JSON is one `JSON_PARSE` error at the line and column of the first problem.
- A value wider than `json.maxValueWidth` (default 300 px) wraps at spaces, and a word wider than it breaks between characters; the row grows taller and its port stays at the row's centre. A string that is a hex colour (`#` and three or six hex digits) and passes core's colour check gets a swatch before its text; any other string is text only.
- A key used twice in an object keeps both rows in source order, and warns `JSON_DUPLICATE_KEY` at the later key.
- The `json` config section has `useMaxWidth` and `maxValueWidth`.
- Text output (`format: 'ascii'`) draws each box as a frame with its header and aligned rows. In LR and RL each edge leaves from its row on the frame's side and enters its child at the header; the items of an array that fans out fork from one line. In TB and BT the edges leave from the middle of the frame, with one `ASCII_DROPPED` warning. `classDef`, `class` and `style` have no effect there (D800).
