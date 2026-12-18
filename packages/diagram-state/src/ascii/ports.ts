import type { Point, Side } from '@mermaid-js/core/layout';

interface Port {
  edge: string;
  group: string;
  side: Side;
  arriving: boolean;
  offset: number;
}

function key(port: Port, arriving: boolean, offset: number): string {
  return `${port.group}:${port.side}:${arriving}:${offset}`;
}

/**
 * The router reserves the ends of lines, not their attachment to a composite.
 * An external arrow ends one cell outside the box. A line to a descendant
 * starts on the border itself. Compare the coordinate along that border so
 * the two can share a port even though their paths have no cell in common.
 */
export class FramePorts {
  private readonly ports: Port[] = [];
  private readonly occupied = new Map<string, string | null>();

  add(edge: string, group: string, side: Side, arriving: boolean, cell: Point): void {
    const offset = side === 'top' || side === 'bottom' ? cell.x : cell.y;
    const port = { edge, group, side, arriving, offset };
    this.ports.push(port);
    const slot = key(port, arriving, offset);
    // One id lets us exclude a loop's own other end. With two distinct ids
    // there is always another transition, even for a loop. Keep this constant
    // space per slot on a crowded border.
    const previous = this.occupied.get(slot);
    this.occupied.set(slot, previous === undefined || previous === edge ? edge : null);
  }

  private touches(port: Port): boolean {
    // Leave at least one blank cell between an incoming and an outgoing line.
    for (let delta = -1; delta <= 1; delta++) {
      const other = this.occupied.get(key(port, !port.arriving, port.offset + delta));
      if (other !== undefined && other !== port.edge) return true;
    }
    return false;
  }

  contacts(): { edge: string }[] {
    return this.ports.filter((port) => this.touches(port));
  }
}
