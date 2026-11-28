/**
 * The Go ports of #1465 against the oracle's vectors (`generated/vectors`): `math/rand` v1 and
 * the pure-Go `math` functions, checked bit for bit (D770, D774). A float is equal when its
 * IEEE 754 bits are, so -0 differs from +0; every NaN equals every NaN, because the payload of
 * a NaN is not something JavaScript keeps.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as goMath from '@mermaid-js/layout-tala/go-math';
import { GoRand } from '@mermaid-js/layout-tala/go-rand';

const VECTORS = join(import.meta.dirname, 'generated', 'vectors');

interface Stream {
  readonly seed: string;
  readonly op: string;
  readonly arg?: string;
  readonly values: readonly (string | number | number[])[];
}
interface Step {
  readonly op: string;
  readonly arg?: string;
  readonly value: string | number | number[];
}
interface RandVectors {
  readonly streams: readonly Stream[];
  readonly mixed: readonly { readonly seed: string; readonly steps: readonly Step[] }[];
}
interface MathVectors {
  readonly functions: readonly {
    readonly name: string;
    readonly arity: number;
    readonly cases: readonly (readonly string[])[];
  }[];
}

const rand = JSON.parse(readFileSync(join(VECTORS, 'rand.json'), 'utf8')) as RandVectors;
const math = JSON.parse(readFileSync(join(VECTORS, 'math.json'), 'utf8')) as MathVectors;

const scratch = new DataView(new ArrayBuffer(8));

function fromHex(hex: string): number {
  scratch.setBigUint64(0, BigInt(`0x${hex}`));
  return scratch.getFloat64(0);
}

function toHex(x: number): string {
  if (Number.isNaN(x)) {
    return 'NaN';
  }
  scratch.setFloat64(0, x);
  return scratch.getBigUint64(0).toString(16).padStart(16, '0');
}

/** Runs one operation on `r` and returns its result as the vectors write it. */
function run(
  r: GoRand,
  op: string,
  arg: string | undefined,
  size: number
): string | number | number[] {
  switch (op) {
    case 'Int63':
      return r.int63().toString();
    case 'Uint64':
      return r.uint64().toString();
    case 'Int31':
      return r.int31();
    case 'Intn':
      return r.intn(Number(arg));
    case 'Int31n':
      return r.int31n(Number(arg));
    case 'Int63n':
      return r.int63n(BigInt(arg ?? '0')).toString();
    case 'Float64':
      return toHex(r.float64());
    case 'Perm':
      return r.perm(size);
    case 'Shuffle': {
      const a = Array.from({ length: size }, (_, i) => i);
      r.shuffle(size, (i, j) => {
        [a[i], a[j]] = [a[j] as number, a[i] as number];
      });
      return a;
    }
    default:
      throw new Error(`unknown op ${op}`);
  }
}

/** The values of a stream: `Perm` and `Shuffle` take their sizes from `arg`, one after another. */
function streamValues(s: Stream): (string | number | number[])[] {
  const r = new GoRand(BigInt(s.seed));
  if (s.op === 'Perm' || s.op === 'Shuffle') {
    return (s.arg ?? '').split(',').map((size) => run(r, s.op, undefined, Number(size)));
  }
  return s.values.map(() => run(r, s.op, s.arg, 0));
}

describe('Go math/rand v1 vectors', () => {
  for (const s of rand.streams) {
    it(`${s.op} ${s.arg ?? ''} from seed ${s.seed}`, () => {
      expect(streamValues(s)).toEqual(s.values);
    });
  }

  for (const m of rand.mixed) {
    it(`a mixed stream from seed ${m.seed}`, () => {
      const r = new GoRand(BigInt(m.seed));
      for (const [i, step] of m.steps.entries()) {
        const size = step.op === 'Perm' || step.op === 'Shuffle' ? Number(step.arg) : 0;
        expect(run(r, step.op, step.arg, size), `step ${i} ${step.op}`).toEqual(step.value);
      }
    });
  }
});

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  Hypot: goMath.hypot,
  Pow: goMath.pow,
  Atan2: goMath.atan2,
  Sin: goMath.sin,
  Cos: goMath.cos,
  Exp: goMath.exp,
  Log: goMath.log,
  Log2: goMath.log2,
  Acos: goMath.acos,
  Mod: goMath.mod,
  Round: goMath.round,
};

describe('Go math vectors', () => {
  it('covers every function of the vectors', () => {
    expect(math.functions.map((f) => f.name).sort()).toEqual(Object.keys(FUNCTIONS).sort());
  });

  for (const fn of math.functions) {
    it(`${fn.name} matches ${fn.cases.length} cases bit for bit`, () => {
      const impl = FUNCTIONS[fn.name] as (...args: number[]) => number;
      const failures: string[] = [];
      for (const c of fn.cases) {
        const args = c.slice(0, fn.arity);
        const want = c[fn.arity] as string;
        const got = toHex(impl(...args.map(fromHex)));
        if (got !== (Number.isNaN(fromHex(want)) ? 'NaN' : want)) {
          failures.push(`${fn.name}(${args.join(', ')}) = ${got}, want ${want}`);
        }
      }
      expect(failures.slice(0, 10)).toEqual([]);
    });
  }
});
