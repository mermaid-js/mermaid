<!-- cspell:ignore Frexp Hypot Intn Ldexp Modf Trunc -->

# @mermaid-js/layout-tala


A TypeScript port of D2's TALA layout engine (epic #1463). The package is private and not wired into Mermaid yet: the plugin, the adapter and the config come with the walking skeleton (#1466). So far it holds the two parts of Go's runtime that TALA's output depends on (#1465), both bit-exact.

| Folder | Ports | From |
| --- | --- | --- |
| `src/go-rand/` | Go `math/rand` v1: `rand.New(rand.NewSource(seed))` with `Int63`, `Uint64`, `Int31`, `Int31n`, `Int63n`, `Intn`, `Float64`, `Perm` and `Shuffle` | `rand.go`, `rng.go` of Go 1.27.4 |
| `src/go-math/` | `Hypot`, `Pow`, `Atan2`, `Sin`, `Cos`, and what they call: `Exp`, `Log`, `Log2`, `Acos`, `Asin`, `Atan`, `Mod`, `Round`, `Frexp`, `Ldexp`, `Modf` | the pure-Go files of `src/math` |

Each file starts with a comment that names the Go file it comes from.

The vectors are in `packages/conformance/src/tala/generated/vectors/`, and `packages/conformance/src/tala/vectors.spec.ts` checks every value bit for bit.

## Rules

- A generator is a value: `new GoRand(seed)`. Two with one seed give one stream, and no module state is shared.
- Arithmetic is plain IEEE 754 in Go's order of operations, never fused (D774). The `math` ports follow Go's pure-Go source, which is what Go runs on `js/wasm`, where the oracle ran. Constants that Go folds at arbitrary precision (`3*Pi/4`, `4/Pi`, `1/Ln2`) are written as their rounded value in `src/go-math/consts.ts`.
- `Sqrt`, `Floor`, `Ceil`, `Trunc` and `Abs` are exact, so they are `Math.*`.
- A NaN is any NaN: JavaScript does not keep the payload.

## Int64: paired 32-bit words, not BigInt

The 607 words of the generator's state are kept as `Uint32Array` pairs (high word first). `Int31`, `Int31n`, `Intn`, `Float64`, `Perm` and `Shuffle`, which TALA calls, then never make a BigInt. `Int63`, `Uint64` and `Int63n` return `bigint` because their results do not fit a number. `Intn` with a bound over 2^31 - 1 takes the `Int63n` path, as Go does.

Measured on 2026-11-28 (Node 22, Apple M-series, loaded machine, best of three, 3,000,000 draws from seed 1, shown per million):

| Draw | Paired words | BigInt (`BigUint64Array`) | BigInt / words |
| --- | --- | --- | --- |
| `Intn(1000)` | 8 ms | 31 ms | 3.7 |
| `Int63` (a bigint either way) | 30 ms per million | 22 ms per million | 0.75 |

`src/go-rand/source-stress.spec.ts` asserts the `Intn` ratio (above 2) against `src/go-rand/bigint-reference.ts`, a BigInt source kept for that and for a stream check.
