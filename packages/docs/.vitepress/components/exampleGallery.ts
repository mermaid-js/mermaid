import type { DiagramMetadata } from '../../../examples/src/types.js';

export interface GalleryExample {
  id: string;
  type: string;
  group: string;
  title: string;
  code: string;
}

const featured = [
  'online-payment-flow',
  'monthly-budget-flow',
  'basic-flowchart',
  'basic-class-inheritance',
  'sales-revenue',
  'trip-planning-with-shapes-and-icons',
  'basic-pie-chart',
  'product-launch-plan',
  'basic-er-schema',
  'basic-state-diagram',
  'basic-git-flow',
  'mermaid-sprint-board',
];

export function buildGallery(groups: DiagramMetadata[]): GalleryExample[] {
  // Allocate the original Markdown heading IDs before changing the display order.
  const used = new Set<string>();
  function anchor(label: string) {
    const base = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    let id = base;
    for (let i = 1; used.has(id); i++) id = base + '-' + i;
    used.add(id);
    return id;
  }
  const items = groups.flatMap(({ name, examples }) => {
    const type = anchor(name);
    return examples.map(({ title, code }) => ({
      type,
      group: name,
      title,
      code: code.trim(),
      id: anchor(title),
    }));
  });
  const rank = (item: GalleryExample) => {
    const index = featured.indexOf(item.id);
    return index < 0 ? featured.length : index;
  };
  return items.sort((a, b) => rank(a) - rank(b));
}

export function matchesExample(item: GalleryExample, type: string, query: string) {
  if (type && item.type !== type) return false;
  const term = query.trim().toLowerCase();
  return (
    !term || [item.title, item.group, item.code].some((value) => value.toLowerCase().includes(term))
  );
}

export function liveEditorUrl(code: string) {
  const bytes = new TextEncoder().encode(
    JSON.stringify({ code, mermaid: '{}', grid: true, panZoom: true, rough: false })
  );
  const encoded = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return 'https://mermaid.live/edit#base64:' + encoded;
}
