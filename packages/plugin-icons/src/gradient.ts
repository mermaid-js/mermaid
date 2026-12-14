/** The allow-listed subset of an icon body's own defs. No element or source ID is replayed. */
import {
  iconCoordinate,
  iconGradientTransform,
  iconStopColor,
  iconStopOffset,
  MAX_ICON_STOPS,
  type IconGradient,
} from '@mermaid-js/core/svg';

const LOCAL_ID = /^[A-Za-z_][\w-]{0,63}$/u;
const MAX_GRADIENTS = 16;

function gradientEnds(raw: ReadonlyMap<string, string>): Omit<IconGradient, 'stops'> | undefined {
  if (
    raw.get('gradientUnits') !== 'userSpaceOnUse' ||
    raw.size !== (raw.has('gradientTransform') ? 7 : 6)
  )
    return undefined;
  const x1 = iconCoordinate(raw.get('x1'));
  const y1 = iconCoordinate(raw.get('y1'));
  const x2 = iconCoordinate(raw.get('x2'));
  const y2 = iconCoordinate(raw.get('y2'));
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined)
    return undefined;
  const rawTransform = raw.get('gradientTransform');
  const transform = rawTransform === undefined ? {} : iconGradientTransform(rawTransform);
  return transform && { x1, y1, x2, y2, ...transform };
}

export interface GradientDefinition {
  readonly id: string;
  readonly ends: Omit<IconGradient, 'stops'> | undefined;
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
  const offset = iconStopOffset(raw.get('offset'));
  const color = iconStopColor(raw.get('stop-color'));
  const stops = definition.stops;
  if (
    !selfClosing ||
    raw.size !== 2 ||
    color === undefined ||
    offset === undefined ||
    offset < (stops.at(-1)?.offset ?? 0) ||
    stops.length >= MAX_ICON_STOPS
  ) {
    definition.valid = false;
    return;
  }
  stops.push({ offset, color });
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
    const gradient =
      !this.byId.has(id) && ends && valid && stops.length >= 2 ? { ...ends, stops } : undefined;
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
