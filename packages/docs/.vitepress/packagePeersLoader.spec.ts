import { describe, expect, it } from 'vitest';
import { loadPackagePeers } from './packagePeersLoader.js';

describe('loadPackagePeers', () => {
  const peers = loadPackagePeers();

  it('reads the peers of the published packages from their manifests', () => {
    expect(peers['@mermaid-js/diagram-flowchart']).toEqual([
      '@mermaid-js/core',
      '@mermaid-js/shared',
    ]);
    expect(peers['@mermaid-js/layout-elk']).toEqual(['@mermaid-js/core']);
    expect(peers['@mermaid-js/shared']).toEqual(['@mermaid-js/core']);
  });

  it('leaves out the peers a package marks as optional', () => {
    // The language service lists every diagram package as an optional peer.
    expect(peers['@mermaid-js/language-service']).toEqual(['@mermaid-js/core']);
  });

  it('leaves out packages without peers and private packages', () => {
    expect(peers.mermaid).toBeUndefined();
    expect(peers['@mermaid-js/mermaid-base']).toBeUndefined();
    expect(peers['@mermaid-js/layout-tala']).toBeUndefined();
  });
});
