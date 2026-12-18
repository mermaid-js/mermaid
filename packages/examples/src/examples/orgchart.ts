import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'orgchart',
  name: 'Organization Chart',
  description: 'Visualize reporting and staff relationships',
  examples: [
    {
      title: 'Company organization',
      isDefault: true,
      code: `orgchart
  CEO
    staff Finance
    Engineering
      Platform
    Sales`,
    },
  ],
} satisfies DiagramMetadata;
