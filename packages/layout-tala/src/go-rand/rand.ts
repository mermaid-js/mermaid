// Ported from Go 1.27.4 src/math/rand/rand.go: the `*Rand` methods that TALA uses, on a
// `rand.New(rand.NewSource(seed))` generator. A generator is a value: two with one seed give
// the same stream, and nothing is shared between instances.
//
// Integers of 64 bits are `bigint`, those of 32 bits or fewer are numbers. The hot paths
// (`int31`, `int31n`, `intn`, `float64`, `perm`, `shuffle`) never create a bigint.
// cspell:ignore intn Intn lemire Lemire's

import { GoPanic } from '../go-runtime/panic.ts';
import { RngSource } from './source.ts';

const INT31_MASK = 0x7fffffff;
const TWO_POW_32 = 4294967296;
const TWO_POW_63 = 9223372036854775808;

/** The high 32 bits of `a * b` for uint32 `a` and `b` (the product has up to 64 bits). */
function mulHigh32(a: number, b: number): number {
  const t1 = (a & 0xffff) * b;
  const t2 = (a >>> 16) * b;
  return Math.floor((t2 + Math.floor(t1 / 65536)) / 65536);
}

export class GoRand {
  private readonly src: RngSource;

  /** Go's `rand.New(rand.NewSource(seed))`; `seed` is an int64. */
  constructor(seed: bigint | number) {
    this.src = new RngSource(seed);
  }

  /**
   * How many steps the source has taken. The oracle records this count after each pipeline
   * stage, so a stage test can start a stream at the place the stage found it.
   */
  get draws(): number {
    return this.src.draws;
  }

  /** Takes `steps` steps and drops the values. Not in Go: for a stage test, with `draws`. */
  discard(steps: number): void {
    for (let i = 0; i < steps; i++) this.src.nextWords();
  }

  /** Go's `Int63`: a non-negative 63-bit integer. */
  int63(): bigint {
    this.src.nextWords();
    return (BigInt(this.src.hi & INT31_MASK) << 32n) | BigInt(this.src.lo);
  }

  /** Go's `Uint64`. */
  uint64(): bigint {
    this.src.nextWords();
    return (BigInt(this.src.hi) << 32n) | BigInt(this.src.lo);
  }

  /** Go's `Uint32`: `Int63() >> 31` as a uint32. */
  uint32(): number {
    this.src.nextWords();
    return (((this.src.hi & INT31_MASK) << 1) | (this.src.lo >>> 31)) >>> 0;
  }

  /** Go's `Int31`: a non-negative 31-bit integer. */
  int31(): number {
    this.src.nextWords();
    return this.src.hi & INT31_MASK;
  }

  /** Go's `Int63n`: a number in `[0, n)`, for `n > 0`. */
  int63n(n: bigint): bigint {
    if (n <= 0n) {
      throw new GoPanic('invalid argument to Int63n');
    }
    if ((n & (n - 1n)) === 0n) {
      return this.int63() & (n - 1n);
    }
    const max = (1n << 63n) - 1n - ((1n << 63n) % n);
    let v = this.int63();
    while (v > max) {
      v = this.int63();
    }
    return v % n;
  }

  /** Go's `Int31n`: a number in `[0, n)`, for `0 < n < 2^31`. */
  int31n(n: number): number {
    if (n <= 0) {
      throw new GoPanic('invalid argument to Int31n');
    }
    if ((n & (n - 1)) === 0) {
      return this.int31() & (n - 1);
    }
    const max = INT31_MASK - (2 ** 31 % n);
    let v = this.int31();
    while (v > max) {
      v = this.int31();
    }
    return v % n;
  }

  /** Go's unexported `int31n`: Lemire's multiply-and-reject, used by `shuffle`. */
  private lemire(n: number): number {
    let v = this.uint32();
    let low = Math.imul(v, n) >>> 0;
    if (low < n) {
      const thresh = ((TWO_POW_32 - n) >>> 0) % n;
      while (low < thresh) {
        v = this.uint32();
        low = Math.imul(v, n) >>> 0;
      }
    }
    return mulHigh32(v, n);
  }

  /** Go's `Intn`: a number in `[0, n)`. `n` is an integer, `0 < n <= 2^53`. */
  intn(n: number): number {
    if (!Number.isSafeInteger(n)) {
      throw new RangeError('Intn takes a safe integer; use int63n with a bigint for larger bounds');
    }
    if (n <= 0) {
      throw new GoPanic('invalid argument to Intn');
    }
    if (n <= INT31_MASK) {
      return this.int31n(n);
    }
    return Number(this.int63n(BigInt(n)));
  }

  /** Go's `Float64`: a number in `[0, 1)`. */
  float64(): number {
    for (;;) {
      this.src.nextWords();
      // float64(int63) rounds to nearest even once, as the sum of two exact terms does.
      const f = ((this.src.hi & INT31_MASK) * TWO_POW_32 + this.src.lo) / TWO_POW_63;
      if (f !== 1) {
        return f;
      }
    }
  }

  /** Go's `Perm`: a random permutation of `0..n-1`. */
  perm(n: number): number[] {
    const m = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      const j = this.intn(i + 1);
      m[i] = m[j] as number;
      m[j] = i;
    }
    return m;
  }

  /** Go's `Shuffle`: Fisher-Yates over `0..n-1`, calling `swap(i, j)`. */
  shuffle(n: number, swap: (i: number, j: number) => void): void {
    if (n < 0) {
      throw new GoPanic('invalid argument to Shuffle');
    }
    let i = n - 1;
    for (; i > INT31_MASK - 1; i--) {
      swap(i, Number(this.int63n(BigInt(i + 1))));
    }
    for (; i > 0; i--) {
      swap(i, this.lemire(i + 1));
    }
  }
}
