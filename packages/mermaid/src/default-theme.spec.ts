import { describe, expect, it } from 'vitest';
import { createMermaid } from './index.ts';

describe('container palettes, square rect/subgraph corners, and diamond tip radius (D907)', () => {
  it('uses cluster palette arrays on subgraphs, keeps plain rects and subgraphs square, and rounds diamond tips when diamondRadius is set', async () => {
    const m = createMermaid();
    m.initialize({
      theme: 'redux-color',
      output: { cssVariables: false },
      themeVariables: {
        diamondRadius: 4,
        clusterBorderArray: ['#d3d6e8', '#eabbd0'],
        clusterBkgArray: ['#f8f9fd', '#fdfafb'],
      },
    });
    const { svg } = await m.render(
      'g',
      'flowchart LR\n  subgraph S1[Group]\n    A[Plain] --> B{Check} --> C(Round)\n  end\n'
    );
    // Cluster rect takes cluster palette arrays and stays square (no rx).
    const clusterRect = /class="cluster"[^>]*><rect([^>]*)>/.exec(svg)?.[1] ?? '';
    expect(clusterRect).toContain('fill="#f8f9fd" stroke="#d3d6e8"');
    expect(clusterRect).not.toContain('rx=');
    // Plain [ ] rectangle stays square (no rx).
    const plainRect = /data-id="A"[^>]*><rect([^>]*)>/.exec(svg)?.[1] ?? '';
    expect(plainRect).not.toContain('rx=');
    // Diamond { } draws a rounded quadratic path when diamondRadius > 0.
    expect(svg).toMatch(/data-id="B"[^>]*><path d="M[^"]*Q[^"]*Z"/);
  });

  it('draws a sharp polygon diamond when diamondRadius is 0', async () => {
    const m = createMermaid();
    m.initialize({
      theme: 'redux-color',
      output: { cssVariables: false },
    });
    const { svg } = await m.render(
      'g',
      'flowchart LR\n  subgraph S1[Group]\n    A[Plain] --> B{Check} --> C(Round)\n  end\n'
    );
    const clusterRect = /class="cluster"[^>]*><rect([^>]*)>/.exec(svg)?.[1] ?? '';
    const plainRect = /data-id="A"[^>]*><rect([^>]*)>/.exec(svg)?.[1] ?? '';
    expect(clusterRect).not.toContain('rx=');
    expect(plainRect).not.toContain('rx=');
    expect(svg).toMatch(/data-id="B"[^>]*><polygon points=/);
  });
});

describe('default and dark themes across diagram types (D907)', () => {
  async function renderLiteral(theme: 'default' | 'dark', source: string): Promise<string> {
    const m = createMermaid();
    m.initialize({ theme, output: { cssVariables: false } });
    return (await m.render('d', source)).svg;
  }

  it.each([
    ['default', '#f0f1fe', '#6a6fdc', '#f8f9fd', '#d3d6e8', '#fdfafb', '#eabbd0', '#454a68'],
    ['dark', '#23254a', '#8a8ff5', '#191a29', '#34374f', '#22151b', '#603a4c', '#c5c8e2'],
  ] as const)(
    'flowchart (%s): indigo nodes, soft subgraph palettes, square rect/subgraphs, rounded diamond and muted edge label ink',
    async (theme, nodeFill, nodeStroke, sg0Fill, sg0Stroke, sg1Fill, sg1Stroke, edgeLabelInk) => {
      const svg = await renderLiteral(
        theme,
        'flowchart LR\n  subgraph S0[One]\n    A[Start] --> C{Check}\n  end\n  subgraph S1[Two]\n    B[End]\n  end\n  C -->|go| B\n'
      );
      expect(svg).toMatch(
        new RegExp(
          `data-id="A"[^>]*><rect(?![^>]*rx=)[^>]*fill="${nodeFill}" stroke="${nodeStroke}"`
        )
      );
      expect(svg).toMatch(
        new RegExp(
          `data-id="C"[^>]*><path d="M[^"]*Q[^"]*Z"[^>]*fill="${nodeFill}" stroke="${nodeStroke}"`
        )
      );
      expect(svg).toMatch(
        new RegExp(
          `data-id="S0"[^>]*><rect(?![^>]*rx=)[^>]*fill="${sg0Fill}" stroke="${sg0Stroke}"`
        )
      );
      expect(svg).toMatch(
        new RegExp(
          `data-id="S1"[^>]*><rect(?![^>]*rx=)[^>]*fill="${sg1Fill}" stroke="${sg1Stroke}"`
        )
      );
      expect(svg).toContain(`fill="${edgeLabelInk}"`);
    }
  );

  it.each([
    ['default', '#f0f1fe', '#feeaf2', '#c3c6dc', '#454a68', '#1f2240', '#dfe1fb', '#f8f9fd'],
    ['dark', '#23254a', '#481c33', '#3d405c', '#c5c8e2', '#e8e9f7', '#34377a', '#191a29'],
  ] as const)(
    'sequence (%s): per-item participant fills, soft lifelines, muted signals and rect fill',
    async (theme, p0, p1, lifeline, signal, signalText, activation, rectFill) => {
      const svg = await renderLiteral(
        theme,
        'sequenceDiagram\n  rect\n    Alice->>+Bob: hi\n    Bob-->>-Alice: ok\n  end\n'
      );
      expect(svg).toContain(`fill="${p0}"`);
      expect(svg).toContain(`fill="${p1}"`);
      expect(svg).toContain(`stroke="${lifeline}"`);
      expect(svg).toContain(`stroke="${signal}"`);
      expect(svg).toContain(`fill="${signalText}"`);
      expect(svg).toContain(`fill="${rectFill}"`);
      // Without per-item fills, activation bars take activationBkgColor.
      const m = createMermaid();
      m.initialize({
        theme,
        output: { cssVariables: false },
        themeVariables: { borderColorArray: [], bkgColorArray: [] },
      });
      const borderOnly = (
        await m.render('d2', 'sequenceDiagram\n  Alice->>+Bob: hi\n  Bob-->>-Alice: ok\n')
      ).svg;
      expect(borderOnly).toContain(`fill="${activation}"`);
    }
  );

  it.each([
    ['default', '#f0f1fe', '#ffffff', '#f8f9fd', '#454a68'],
    ['dark', '#23254a', '#13141f', '#191a29', '#c5c8e2'],
  ] as const)(
    'state (%s): composite title/body/alt fills and muted transition labels',
    async (theme, titleBkg, bodyBkg, altBkg, labelInk) => {
      const svg = await renderLiteral(
        theme,
        'stateDiagram-v2\n  state Outer {\n    state Inner {\n      A --> B : step\n    }\n  }\n'
      );
      expect(svg).toContain(`fill="${titleBkg}"`);
      expect(svg).toContain(`fill="${bodyBkg}"`);
      expect(svg).toContain(`fill="${altBkg}"`);
      expect(svg).toContain(`fill="${labelInk}"`);
    }
  );

  it.each([
    ['default', '#f0f1fe', '#feeaf2', '#ffffff', '#f7f8ff'],
    ['dark', '#23254a', '#481c33', '#1b1c2c', '#20223a'],
  ] as const)(
    'er (%s): full per-entity tint and alternating row fills when bkgColorArray is empty',
    async (theme, e0, e1, rowOdd, rowEven) => {
      const svg = await renderLiteral(
        theme,
        'erDiagram\n  USER {\n    int id\n    string name\n  }\n  ORDER {\n    int id\n  }\n  USER ||--o{ ORDER : places\n'
      );
      expect(svg).toContain(`fill="${e0}"`);
      expect(svg).toContain(`fill="${e1}"`);
      const m = createMermaid();
      m.initialize({
        theme,
        output: { cssVariables: false },
        themeVariables: { borderColorArray: [], bkgColorArray: [] },
      });
      const plain = (
        await m.render('d3', 'erDiagram\n  USER {\n    int id\n    string name\n  }\n')
      ).svg;
      expect(plain).toContain(`fill="${rowOdd}"`);
      expect(plain).toContain(`fill="${rowEven}"`);
    }
  );

  it.each([
    ['default', '#ffffff', '#1f2240'],
    ['dark', '#13141f', '#e8e9f7'],
  ] as const)(
    'pie (%s): data palette slices, background strokes, opaque slices and dark navy slice labels',
    async (theme, sliceStroke, titleInk) => {
      const svg = await renderLiteral(theme, 'pie title Split\n  "A" : 60\n  "B" : 40\n');
      expect(svg).toContain('fill="#a9adf0"');
      expect(svg).toContain('fill="#fdc0dc"');
      expect(svg).toContain(`stroke="${sliceStroke}"`);
      expect(svg).not.toContain('opacity="0.7"');
      expect(svg).toContain('fill="#1f2240"');
      expect(svg).toContain(`fill="${titleInk}"`);
    }
  );
});
