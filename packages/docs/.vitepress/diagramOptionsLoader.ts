import { readManifests } from '../../../tools/gen-config/src/registry.ts';
import { DIAGRAM_LABELS, type DiagramOption } from './components/setupOptions.js';

const TOP_DIAGRAM_IDS = ['flowchart', 'sequence', 'class', 'state', 'er'];

function humanizeId(id: string): string {
  const spaced = id.replace(/([a-z])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Derives `DiagramOption[]` directly from `packages/diagram-*\/package.json`
 * manifests via `tools/gen-config/src/registry.ts`.
 */
export function loadDiagramOptions(): DiagramOption[] {
  const options: DiagramOption[] = readManifests().map(({ name, manifest }) => ({
    id: manifest.id,
    pkg: name,
    exportName: manifest.export,
    label: DIAGRAM_LABELS[manifest.id] ?? humanizeId(manifest.id),
    supportsAscii: Boolean(manifest.ascii),
  }));

  return options.sort((a, b) => {
    const ia = TOP_DIAGRAM_IDS.indexOf(a.id);
    const ib = TOP_DIAGRAM_IDS.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.label.localeCompare(b.label, 'en');
  });
}
