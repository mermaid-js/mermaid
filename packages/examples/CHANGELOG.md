# @mermaid-js/examples

## 13.0.0

### Patch Changes

- [#9370](https://github.com/mermaid-js/mermaid/pull/9370) [`459884b`](https://github.com/mermaid-js/mermaid/commit/459884b23387c8c7cbda345a33b73025cac91c12) Thanks [@knsv-bot](https://github.com/knsv-bot)! - Improve the default Three-Tier Web Architecture block diagram example and update state diagram examples to use `stateDiagram`.

- [#9107](https://github.com/mermaid-js/mermaid/pull/9107) [`da9170b`](https://github.com/mermaid-js/mermaid/commit/da9170b7ee031f31b1fbc4ba91a3b6b83f6c0e71) Thanks [@sidharthv96](https://github.com/sidharthv96)! - feat: first release of `@mermaid-js/examples` for Mermaid v13.

- [#9108](https://github.com/mermaid-js/mermaid/pull/9108) [`f33d08d`](https://github.com/mermaid-js/mermaid/commit/f33d08df035a0b36ea81423dbc3041efdb19d858) Thanks [@sidharthv96](https://github.com/sidharthv96)! - Add top-level `main` and `types` fields, `typesVersions` subpath mappings, and `./package.json` exports across published packages, export CDN bundle files in `mermaid`, align `@mermaid-js/language-server` Node engine to `>=20.19`, and ignore non-object inputs passed to `mermaid.initialize()`.

## 13.0.0-beta.2

### Patch Changes

- [#9370](https://github.com/mermaid-js/mermaid/pull/9370) [`459884b`](https://github.com/mermaid-js/mermaid/commit/459884b23387c8c7cbda345a33b73025cac91c12) Thanks [@knsv-bot](https://github.com/knsv-bot)! - Improve the default Three-Tier Web Architecture block diagram example and update state diagram examples to use `stateDiagram`.

## 13.0.0-beta.1

### Patch Changes

- [#9107](https://github.com/mermaid-js/mermaid/pull/9107) [`da9170b`](https://github.com/mermaid-js/mermaid/commit/da9170b7ee031f31b1fbc4ba91a3b6b83f6c0e71) Thanks [@sidharthv96](https://github.com/sidharthv96)! - feat: first release of `@mermaid-js/examples` for Mermaid v13.

- [#9108](https://github.com/mermaid-js/mermaid/pull/9108) [`f33d08d`](https://github.com/mermaid-js/mermaid/commit/f33d08df035a0b36ea81423dbc3041efdb19d858) Thanks [@sidharthv96](https://github.com/sidharthv96)! - Add top-level `main` and `types` fields, `typesVersions` subpath mappings, and `./package.json` exports across published packages, export CDN bundle files in `mermaid`, align `@mermaid-js/language-server` Node engine to `>=20.19`, and ignore non-object inputs passed to `mermaid.initialize()`.

## 2.0.0

### Major Changes

- [#8213](https://github.com/mermaid-js/mermaid/pull/8213) [`33442fd`](https://github.com/mermaid-js/mermaid/commit/33442fddbf91852417ac2805afbd35aba0facbe1) Thanks [@aloisklink](https://github.com/aloisklink)! - chore!: require ES2024, Safari 17.4+, Node.JS v22.12+

  Mermaid is now built to target Safari 17.4+ and ES2024. If you need to support
  older browsers, you may need to polyfill or transpile mermaid.

  Safari 17.4+ has been chosen as the floor, as unlike Firefox/Chrome,
  older iOS devices don't get major Safari updates.

  Node.JS v22.12+ is also declared as requirement in our `package.json` files,
  but as mermaid requires a browser, this is mainly so we can use dependencies that
  also declare a Node.JS v22.12+ requirement, without causing issues for users when
  running `npm install`.

### Minor Changes

- [#8048](https://github.com/mermaid-js/mermaid/pull/8048) [`7a3c1a8`](https://github.com/mermaid-js/mermaid/commit/7a3c1a832b80066850d179a36fa7a0a3690134c4) Thanks [@knsv-bot](https://github.com/knsv-bot)! - feat: add UML use case diagrams with actors, use cases, system boundaries, relationships, stereotypes, notes, JSON tables, class and style support, accessibility metadata, and business variants.

## 1.4.0

### Minor Changes

- [#7832](https://github.com/mermaid-js/mermaid/pull/7832) [`c637c35`](https://github.com/mermaid-js/mermaid/commit/c637c35d2821d363ee81dcfb82d6e65b4f9f18f2) Thanks [@sidharthv96](https://github.com/sidharthv96)! - feat: add relatable, real-world examples for every diagram type, showcasing each diagram's strengths

## 1.3.0

### Minor Changes

- [#7915](https://github.com/mermaid-js/mermaid/pull/7915) [`f707c3d`](https://github.com/mermaid-js/mermaid/commit/f707c3daa78811370ef3df065985bab4dc0ac6c9) Thanks [@sidharthv96](https://github.com/sidharthv96)! - feat(examples): Add relatable, real-world examples for every diagram type, showcasing each diagram's strengths

## 1.2.0

### Minor Changes

- [#7526](https://github.com/mermaid-js/mermaid/pull/7526) [`efe218a`](https://github.com/mermaid-js/mermaid/commit/efe218a47fb5a4c2bd5489b48ce69213b141e519) Thanks [@ashishjain0512](https://github.com/ashishjain0512)! - add new TreeView diagram

## 1.1.0

### Minor Changes

- [#7387](https://github.com/mermaid-js/mermaid/pull/7387) [`acce4db`](https://github.com/mermaid-js/mermaid/commit/acce4db7a1bd8801666f1a9667a63e4010ec2020) Thanks [@exoego](https://github.com/exoego)! - feat: Add Ishikawa diagram (ishikawa-beta)

## 1.0.0

### Minor Changes

- [#6453](https://github.com/mermaid-js/mermaid/pull/6453) [`4936ef5`](https://github.com/mermaid-js/mermaid/commit/4936ef5c306d2f892cca9a95a5deac4af6d4882b) Thanks [@sidharthv96](https://github.com/sidharthv96)! - feat: Add examples for diagrams in the `@mermaid-js/examples` package

### Patch Changes

- [#6510](https://github.com/mermaid-js/mermaid/pull/6510) [`7a38eb7`](https://github.com/mermaid-js/mermaid/commit/7a38eb715d795cd5c66cb59357d64ec197b432e6) Thanks [@sidharthv96](https://github.com/sidharthv96)! - chore: Move packet diagram out of beta

- Updated dependencies [[`5acbd7e`](https://github.com/mermaid-js/mermaid/commit/5acbd7e762469d9d89a9c77faf6617ee13367f3a), [`d90634b`](https://github.com/mermaid-js/mermaid/commit/d90634bf2b09e586b055729e07e9a1a31b21827c), [`7a38eb7`](https://github.com/mermaid-js/mermaid/commit/7a38eb715d795cd5c66cb59357d64ec197b432e6), [`3e3ae08`](https://github.com/mermaid-js/mermaid/commit/3e3ae089305e1c7b9948b9e149eba6854fe7f2d6), [`d3e2be3`](https://github.com/mermaid-js/mermaid/commit/d3e2be35be066adeb7fd502b4a24c223c3b53947), [`637680d`](https://github.com/mermaid-js/mermaid/commit/637680d4d9e39b4f8cb6f05b4cb261e8f5693ac3)]:
  - mermaid@11.9.0
