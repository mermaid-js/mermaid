/** The allow-listed subset of an icon body's own defs. No element or source ID is replayed. */
import { iconGradientGeometry, iconGradientStop, type IconGradient } from '@mermaid-js/core/svg';

const LOCAL_ID = /^[A-Za-z_][\w-]{0,63}$/u;
const MAX_GRADIENTS = 16;

function gradientEnds(
  raw: ReadonlyMap<string, string>
): Omit<IconGradient, 'kind' | 'stops'> | undefined {
  if (
    raw.get('gradientUnits') !== 'userSpaceOnUse' ||
    raw.size !== (raw.has('gradientTransform') ? 7 : 6)
  )
    return undefined;
  return iconGradientGeometry({
    x1: raw.get('x1'),
    y1: raw.get('y1'),
    x2: raw.get('x2'),
    y2: raw.get('y2'),
    gradientTransform: raw.get('gradientTransform'),
  });
}

export interface GradientDefinition {
  readonly id: string;
  readonly ends: Omit<IconGradient, 'kind' | 'stops'> | undefined;
  readonly stops: IconGradient['stops'][number][];
  valid: boolean;
}

export function startGradient(raw: ReadonlyMap<string, string>): GradientDefinition | undefined {
  const id = raw.get('id');
  if (!id || !LOCAL_ID.test(id)) return undefined;
  return { id, ends: gradientEnds(raw), stops: [], valid: true };
}

export function addStop(
  definition: GradientDefinition,
  raw: ReadonlyMap<string, string>,
  selfClosing: boolean
): void {
  if (!definition.valid) return;
  const stops = definition.stops;
  const stop = iconGradientStop(raw.get('offset'), raw.get('stop-color'), stops);
  if (!selfClosing || raw.size !== 2 || !stop) {
    definition.valid = false;
    return;
  }
  stops.push(stop);
}

export class GradientLibrary {
  private readonly byId = new Map<string, IconGradient | undefined>();
  private readonly defs = new Set<number>();
  private overflow = false;
  simplified = false;

  markDefs(position: number): void {
    if (this.defs.size < MAX_GRADIENTS) this.defs.add(position);
    else this.simplified = true;
  }

  add(definition: GradientDefinition): void {
    if (this.byId.size >= MAX_GRADIENTS) {
      this.simplified = this.overflow = true;
      return;
    }
    const { id, ends, stops, valid } = definition;
    const gradient: IconGradient | undefined =
      !this.byId.has(id) && ends && valid && stops.length >= 2
        ? { kind: 'icon', ...ends, stops }
        : undefined;
    if (!gradient) this.simplified = true;
    this.byId.set(id, gradient);
  }

  get(id: string): IconGradient | undefined {
    return this.overflow ? undefined : this.byId.get(id);
  }

  acceptsDefs(position: number): boolean {
    return this.defs.has(position);
  }
}
