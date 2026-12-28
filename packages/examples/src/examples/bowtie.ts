import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'bowtie',
  name: 'Bowtie Diagram',
  description: 'Show supplied threats, a top event, barriers and potential consequences.',
  examples: [
    {
      title: 'Service notification barriers',
      isDefault: true,
      code: `bowtie-beta
title Synthetic service notification
accDescr: Supplied possible progression; control effectiveness is not established.
hazard H "Time-sensitive notifications"
topEvent TOP "Notification unavailable"
threat T "Routing mismatch"
preventiveBarrier P "Validate the route"
mitigativeBarrier M "Use an alternative channel"
consequence C "Delayed simulated review"
threatPath T --> P --> TOP
consequencePath TOP --> M --> C
`,
    },
  ],
} satisfies DiagramMetadata;
