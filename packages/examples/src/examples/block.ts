import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'block',
  name: 'Block Diagram',
  description: 'Create block-based visualizations with beta styling',
  examples: [
    {
      title: 'Three-Tier Web Architecture',
      isDefault: true,
      code: `block-beta
  columns 1
  block:presentation
    columns 3
    user(("User"))
    r1<[" "]>(right)
    ui["Web UI"]
  end
  d1<["HTTPS"]>(down)
  block:application
    columns 3
    api["API Server"]
    r2<[" "]>(right)
    auth["Auth Service"]
  end
  d2<["SQL"]>(down)
  block:data
    columns 3
    db[("Database")]
    space
    cache[("Cache")]
  end`,
    },
    {
      title: 'Block Arrows and Nested Blocks',
      code: `block-beta
columns 1
  db(("DB"))
  blockArrowId6<["&nbsp;&nbsp;&nbsp;"]>(down)
  block:ID
    A
    B["A wide one in the middle"]
    C
  end
  space
  D
  ID --> D
  C --> D
  style B fill:#969,stroke:#333,stroke-width:4px`,
    },
  ],
} satisfies DiagramMetadata;
