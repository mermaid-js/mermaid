<script setup lang="ts">
import { computed } from 'vue';
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';
import V13Live, { type LiveSample } from './V13Live.vue';

/** The author tab (`/v13/authors`): for someone who writes diagrams inside a tool. */

const props = defineProps<{ data: SiteData }>();

// A2: one sample for each type that may be listed in `betterLook` in the data file.
const BETTER_LOOK: Record<string, LiveSample> = {
  architecture: {
    label: 'Architecture',
    source: `architecture-beta
    group public(cloud)[Public]
    group private(server)[Private]

    service web(internet)[Web] in public
    service api(server)[API] in private
    service queue(server)[Queue] in private
    service db(database)[Database] in private
    service files(disk)[Files] in private

    web:R --> L:api
    api:R --> L:queue
    api:B --> T:db
    queue:B --> T:files
`,
  },
  mindmap: {
    label: 'Mindmap',
    source: `mindmap
    root((Launch))
        Product
            Pricing
            Onboarding
        Marketing
            Web site
            Newsletter
            Launch event
        Support
            Help pages
            Training
`,
  },
  gitGraph: {
    label: 'Git graph',
    source: `gitGraph
    commit
    branch develop
    commit
    commit
    checkout main
    merge develop
    branch feature
    commit
    commit
    checkout main
    merge feature
`,
  },
};

const betterLook = computed(() =>
  props.data.betterLook.flatMap((type) => (type && BETTER_LOOK[type] ? [BETTER_LOOK[type]] : []))
);

const STRUCTURE: LiveSample[] = [
  {
    label: 'JSON',
    source: `json
{
  "name": "checkout",
  "version": 3,
  "steps": ["cart", "payment", "receipt"],
  "retry": { "times": 2, "backoff": "1s" }
}
`,
  },
  {
    label: 'YAML',
    source: `yaml
name: checkout
version: 3
steps:
  - cart
  - payment
  - receipt
retry:
  times: 2
  backoff: 1s
`,
  },
];

const NESTED: LiveSample[] = [
  {
    label: 'Nested',
    source: `flowchart LR
    Start --> login
    mermaid login["Login flow"] {
        sequenceDiagram
            User->>Server: credentials
            Server-->>User: token
    }
    login --> Dashboard
`,
  },
];

// A5: only types that have text output.
const TEXT: LiveSample[] = [
  {
    label: 'Flowchart',
    source: `flowchart LR
    A[Browser] --> B{Cached?}
    B -- yes --> C[Serve]
    B -- no --> D[(Database)]
`,
  },
  {
    label: 'Sequence',
    source: `sequenceDiagram
    Alice->>Bob: Is the order paid?
    Bob-->>Alice: Yes
`,
  },
  {
    label: 'Entity relationship',
    source: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE : contains
`,
  },
];
</script>

<template>
  <section id="your-diagram" class="v13-section">
    <h2 class="v13-h2">Your diagrams still work</h2>
    <p class="v13-lead">Paste any diagram above. v13 reads the same text as v12.</p>
    <p class="v13-note">Rendered in your browser. Nothing is uploaded.</p>
  </section>

  <section id="better-look" class="v13-section">
    <h2 class="v13-h2">Old diagrams, better drawn</h2>
    <p class="v13-lead">
      Flowcharts look the way you know them. Several other types have been redrawn.
    </p>
    <V13Live
      id="v13-better-look"
      :data="props.data"
      :samples="betterLook"
      :sides="['v12', 'v13']"
      :editable="false"
    />
  </section>

  <section id="new-diagrams" class="v13-section">
    <h2 class="v13-h2">New: JSON and YAML diagrams</h2>
    <p class="v13-lead">Paste a JSON or YAML document and get a diagram of its structure.</p>
    <V13Live id="v13-structure" :data="props.data" :samples="STRUCTURE" />
  </section>

  <section id="nested" class="v13-section">
    <h2 class="v13-h2">Diagrams inside diagrams</h2>
    <p class="v13-lead">A node in a flowchart or state diagram can hold another diagram.</p>
    <V13Live id="v13-nested" :data="props.data" :samples="NESTED" />
  </section>

  <section id="text" class="v13-section">
    <h2 class="v13-h2">Diagrams as plain text</h2>
    <p class="v13-lead">
      v13 can draw a diagram with text characters, for terminals, code comments and plain-text mail.
    </p>
    <V13Live id="v13-text" :data="props.data" :samples="TEXT" text />
  </section>

  <section id="also-new" class="v13-section">
    <h2 class="v13-h2">Also new</h2>
    <ul class="v13-list">
      <li>
        <strong>It is faster.</strong> Up to {{ props.data.speed.headline }}× faster, median of 30
        renders in Chromium. <a :href="withSiteBase('/v13/#speed')">See the race.</a>
      </li>
      <li><code>theme: 'auto'</code> follows the reader's light or dark setting.</li>
      <li>
        Mindmaps and architecture diagrams have new layout engines, <code>tree</code> and
        <code>compass</code>.
      </li>
      <li>Line breaks with <code>\n</code> work in every diagram type.</li>
    </ul>
  </section>
</template>
