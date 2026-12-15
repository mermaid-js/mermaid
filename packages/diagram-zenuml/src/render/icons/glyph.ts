import {
  pathBuilder,
  rotate,
  transforms,
  translate,
  type PathData,
  type Transform,
} from '@mermaid-js/core/svg';

function bounded(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 1e6)
    throw new RangeError('Invalid icon geometry');
  return value;
}

function control(point: number, previous: number, reflect: boolean): number {
  return reflect ? bounded(2 * point - previous) : point;
}

/** Decode bounded path commands to numeric writer operations. No source string reaches the writer. */
export function checkedPathData(value: string): PathData {
  if (value.length > 8192 || !/^\s*[Mm]/.test(value)) throw new TypeError('Invalid icon path');
  const path = pathBuilder();
  const decimal = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?/y;
  let i = 0;
  function skip(): void {
    while (i < value.length && /[ ,\t\r\n]/.test(value.charAt(i))) i++;
  }
  function read(): number {
    skip();
    decimal.lastIndex = i;
    const match = decimal.exec(value);
    if (!match) throw new TypeError('Expected icon coordinate');
    i = decimal.lastIndex;
    return bounded(Number(match[0]));
  }
  function flag(): boolean {
    skip();
    const bit = value.charAt(i++);
    if (bit !== '0' && bit !== '1') throw new TypeError('Expected arc flag');
    return bit === '1';
  }
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0,
    cx = 0,
    cy = 0,
    command = '',
    last = '';
  function curve(op: string, nextX: () => number, nextY: () => number): [number, number] {
    const cubic = op === 'C' || op === 'S';
    const explicit = op === 'C' || op === 'Q';
    const reflect = cubic ? last === 'C' || last === 'S' : last === 'Q' || last === 'T';
    const x1 = explicit ? nextX() : control(x, cx, reflect);
    const y1 = explicit ? nextY() : control(y, cy, reflect);
    cx = cubic ? nextX() : x1;
    cy = cubic ? nextY() : y1;
    const endX = nextX(),
      endY = nextY();
    if (cubic) path.curveTo(x1, y1, cx, cy, endX, endY);
    else path.quadTo(cx, cy, endX, endY);
    return [endX, endY];
  }
  skip();
  while (i < value.length) {
    if (/[A-Za-z]/.test(value.charAt(i))) command = value.charAt(i++);
    const op = command.toUpperCase();
    const relative = op !== command;
    const nextX = () => bounded(read() + (relative ? x : 0));
    const nextY = () => bounded(read() + (relative ? y : 0));
    let endX = x,
      endY = y;
    switch (op) {
      case 'Z':
        path.close();
        endX = startX;
        endY = startY;
        command = '';
        break;
      case 'M':
        startX = endX = nextX();
        startY = endY = nextY();
        path.moveTo(endX, endY);
        command = relative ? 'l' : 'L';
        break;
      case 'L':
        endX = nextX();
        endY = nextY();
        path.lineTo(endX, endY);
        break;
      case 'H':
        endX = nextX();
        path.lineTo(endX, y);
        break;
      case 'V':
        endY = nextY();
        path.lineTo(x, endY);
        break;
      case 'C':
      case 'S':
      case 'Q':
      case 'T':
        [endX, endY] = curve(op, nextX, nextY);
        break;
      case 'A': {
        const rx = read(),
          ry = read(),
          rotation = read(),
          large = flag(),
          sweep = flag();
        endX = nextX();
        endY = nextY();
        path.arcTo(rx, ry, rotation, large, sweep, endX, endY);
        break;
      }
      default:
        throw new TypeError('Unsupported icon command');
    }
    x = endX;
    y = endY;
    last = op;
    skip();
  }
  return path.done();
}

export function iconArtworkTransform(
  offset?: readonly [number, number],
  angle?: number
): Transform {
  const parts: Transform[] = [];
  if (offset) parts.push(translate(bounded(offset[0]), bounded(offset[1])));
  if (angle !== undefined) parts.push(rotate(bounded(angle)));

  return transforms(...parts);
}
