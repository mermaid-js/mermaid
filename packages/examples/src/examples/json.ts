import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'json',
  name: 'JSON Diagram',
  description: 'Visualize JSON documents as connected boxes of key-value rows',
  examples: [
    {
      title: 'API Response',
      isDefault: true,
      code: `json
{
  "id": "ord_1042",
  "status": "shipped",
  "customer": {
    "name": "Ada Lovelace",
    "email": "ada@example.com"
  },
  "items": [
    { "sku": "BOOK-01", "qty": 1, "price": 29.99 },
    { "sku": "PEN-04", "qty": 2, "price": 4.5 }
  ],
  "paid": true
}`,
    },
    {
      title: 'Styled Configuration',
      code: `json
direction TB
classDef highlight fill:#fff5ad,stroke:#d4a017
class database highlight
{
  "service": "billing-api",
  "port": 8080,
  "database": {
    "host": "db.internal",
    "pool": 16,
    "ssl": true
  },
  "features": ["invoices", "webhooks"]
}`,
    },
  ],
} satisfies DiagramMetadata;
