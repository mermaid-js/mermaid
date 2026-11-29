// Mermaid's own code, under the MIT License: see the NOTICE file.

// The Go `math` functions TALA calls, as pure-Go ports (D774). Names follow Go, in camelCase.
// cspell:ignore copysign frexp frombits ldexp modf nextafter signbit

export { acos, asin, atan, atan2 } from './atan.ts';
export {
  copysign,
  float64bits,
  float64frombits,
  frexp,
  isInf,
  ldexp,
  modf,
  signbit,
} from './bits.ts';
export { exp } from './exp.ts';
export { hypot } from './hypot.ts';
export { log, log2 } from './log.ts';
export { bitsLen } from './math-bits.ts';
export { mod, round } from './mod.ts';
export { nextafter } from './nextafter.ts';
export { pow } from './pow.ts';
export { cos, sin } from './sin.ts';
