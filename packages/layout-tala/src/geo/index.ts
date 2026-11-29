// Mermaid's own code, under the MIT License: see the NOTICE file.

// D2's `lib/geo`, as far as the port uses it. One import for the code outside the package's
// `src` (the conformance harness); inside it, import the file that has what you need.

export type { Box } from './box.ts';
export { Orientation } from './orientation.ts';
export { copyPoint, newPoint } from './point.ts';
export type { Point } from './point.ts';
