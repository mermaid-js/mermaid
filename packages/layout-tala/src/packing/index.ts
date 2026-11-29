// Mermaid's own code, under the MIT License: see the NOTICE file.

// TALA's `internal/packing`: what the conformance harness drives directly (the Go overlay
// differential of `packages/conformance/src/tala/packing-pins.spec.ts`). Inside the package,
// import the file that has what you need.

export { packAtomic } from './binpack.ts';
export { newWorkGuard } from './guard.ts';
