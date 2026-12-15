<script setup lang="ts">
import { withSiteBase } from '../theme/siteBase.js';
import type { SiteData } from '../v13Demo.js';

defineProps<{ data: SiteData; authors: boolean }>();
</script>

<template>
  <header class="release">
    <div class="intro">
      <h1>
        <span class="version">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M3 4a1 1 0 0 1 1-1h8l9 9a1.5 1.5 0 0 1 0 2l-7 7a1.5 1.5 0 0 1-2 0l-9-9z" />
            <circle cx="8" cy="8" r="1.25" />
          </svg>
          Mermaid v13
        </span>
        <template v-if="authors">New ways<br /><em>to draw.</em></template>
        <template v-else>Same syntax.<br /><em>New engine.</em></template>
      </h1>
      <p v-if="authors">
        Explore new layouts, nest diagrams, and visualize the structure of JSON and YAML files.
      </p>
      <p v-else>
        Render diagrams up to {{ data.speed.headline }}× faster, run Mermaid without a browser, and
        export to SVG or plain text.
      </p>
      <div class="actions">
        <a class="primary" :href="authors ? '#new-diagrams' : withSiteBase(data.links.docs)">
          {{ authors ? 'Try JSON & YAML' : 'Get started' }}
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 8h12M9 3l5 5-5 5" />
          </svg>
        </a>
        <a v-if="data.links.migration" :href="withSiteBase(data.links.migration)"
          >Migration guide</a
        >
      </div>
    </div>

    <!-- A release mark drawn from branching paths and flowchart nodes. -->
    <div class="art" aria-hidden="true">
      <svg viewBox="0 0 560 344" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <defs>
          <linearGradient id="release-ink" x1="0" x2="0.9" y1="0" y2="1">
            <stop stop-color="#ff713e" />
            <stop offset=".44" stop-color="#ff3569" />
            <stop offset="1" stop-color="#d00063" />
          </linearGradient>
          <path id="release-one" d="M100 130 182 58V282" />
          <path
            id="release-three"
            d="M287 62H394Q442 62 442 110V122Q442 170 394 170H334H394Q450 170 450 226V230Q450 282 394 282H285"
          />
        </defs>

        <g stroke="currentColor" stroke-width="1.6" class="branches">
          <path
            d="M25 218H80Q100 218 100 238V262Q100 282 120 282H182M182 58H229Q249 58 249 78V150Q249 170 269 170H334M394 170H490Q510 170 510 150V92"
          />
          <path
            d="M182 220H264Q285 220 285 241V282M287 62V40Q287 24 303 24H352M450 226H503Q523 226 523 246V286"
            stroke-dasharray="4 6"
          />
          <path
            d="M60 218H100V130M182 282H221Q237 282 237 298V321M334 170V125Q334 109 350 109H442"
          />
        </g>
        <g stroke="url(#release-ink)" stroke-width="38">
          <use href="#release-one" />
          <use href="#release-three" />
        </g>
        <g stroke="#fff" stroke-opacity=".7" stroke-width="1.8" stroke-dasharray="3 7">
          <use href="#release-one" />
          <use href="#release-three" />
        </g>
        <g class="nodes" stroke-width="2">
          <circle cx="100" cy="130" r="13" />
          <circle cx="182" cy="58" r="6" />
          <rect x="167" y="266" width="30" height="30" rx="6" />
          <path d="M334 151 353 170 334 189 315 170Z" />
          <rect x="264" y="49" width="46" height="26" rx="13" />
          <circle cx="285" cy="282" r="13" />
          <circle cx="442" cy="109" r="6" />
          <circle cx="450" cy="226" r="6" />
          <circle cx="100" cy="218" r="5" />
          <rect x="20" y="213" width="10" height="10" rx="2" />
          <path d="M510 76 523 89 510 102 497 89Z" />
          <circle cx="523" cy="286" r="5" />
          <path d="m345 18 9 6-9 6m-114 285 6 8 6-8" fill="none" />
        </g>
        <g fill="currentColor">
          <circle cx="285" cy="282" r="6" />
          <circle cx="100" cy="130" r="4" />
          <path d="M283 55l11 7-11 7z" />
        </g>
      </svg>
    </div>
  </header>
</template>

<style scoped>
.release {
  display: grid;
  grid-template-columns: 1fr 1.05fr;
  align-items: center;
  gap: 20px;
  padding: 32px 0;
}

.intro {
  position: relative;
  z-index: 1;
}

.version {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--v13-accent);
  margin-bottom: 18px;
  font: 600 0.925rem/1.3 var(--vp-font-family-mono);
  letter-spacing: -0.025em;
}

h1 {
  font-size: clamp(3.25rem, 5.55vw, 4.65rem);
  font-weight: 670;
  letter-spacing: -0.052em;
  line-height: 1.01;
  color: var(--v13-ink);
}

em {
  font-style: normal;
  color: var(--v13-accent);
}

.intro p {
  max-width: 46ch;
  margin: 20px 0 26px;
  font-size: clamp(1rem, 1.4vw, 1.125rem);
  line-height: 1.55;
  color: var(--vp-c-text-2);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.actions a {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--vp-c-divider);
  padding: 10px 18px;
  border-radius: 9px;
  font-size: 0.925rem;
  font-weight: 590;
  line-height: 1.5;
  color: var(--v13-ink);
}

.actions .primary {
  color: white;
  background: #d00956;
  border-color: transparent;
}

.actions svg {
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}

.actions a:hover {
  background: var(--vp-c-bg-soft);
}

.actions .primary:hover {
  background: #b30948;
}

.art {
  position: relative;
  color: var(--v13-ink);
}

.art::before {
  content: '';
  position: absolute;
  inset: -10% -4%;
  background: radial-gradient(
      color-mix(in srgb, var(--v13-ink) 20%, transparent) 0.85px,
      transparent 1px
    )
    center / 16px 16px;
  mask-image: radial-gradient(ellipse, #000 47%, transparent 74%);
}

.art svg {
  position: relative;
  display: block;
  width: 96%;
  margin-left: auto;
}

.branches {
  opacity: 0.55;
}

.nodes {
  fill: var(--vp-c-bg);
  stroke: currentColor;
}

@media (max-width: 900px) {
  .release {
    grid-template-columns: 1.08fr 1fr;
    gap: 0;
    padding: 30px 0;
  }
  h1 {
    font-size: clamp(2.3rem, 5.8vw, 3.25rem);
  }
  .actions a {
    font-size: 0.875rem;
    padding: 9px 13px;
  }
}

@media (max-width: 699px) {
  .release {
    display: block;
    position: relative;
    padding: 26px 0;
  }
  .version {
    margin-bottom: 14px;
    font-size: 0.8rem;
  }
  h1 {
    font-size: clamp(1.65rem, 8vw, 3.4rem);
  }
  .art {
    position: absolute;
    width: 39%;
    top: 36px;
    right: 0;
  }
  .intro p {
    margin: 16px 0 18px;
    font-size: 0.9375rem;
    max-width: 54ch;
  }
  .actions {
    gap: 8px;
  }
  .actions a {
    font-size: 0.8125rem;
    padding: 9px 12px;
  }
}
</style>
