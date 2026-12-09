import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'yaml',
  name: 'YAML Diagram',
  description: 'Visualize YAML documents as connected boxes of mappings and sequences',
  examples: [
    {
      title: 'Service Configuration',
      isDefault: true,
      code: `yaml
service: web-app
replicas: 3
database:
  host: db.internal
  port: 5432
  ssl: true
routes:
  - path: /api/health
    method: GET
  - path: /api/orders
    method: POST`,
    },
    {
      title: 'CI Pipeline with Styling',
      code: `yaml
direction TB
classDef focus fill:#e8f5e9,stroke:#2e7d32
class deploy focus
name: release
triggers:
  - push
  - pull_request
build:
  node: 22
  command: pnpm build
deploy:
  environment: production
  dryRun: false`,
    },
  ],
} satisfies DiagramMetadata;
