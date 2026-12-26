<script setup lang="ts">
import { data as copyright } from '../copyright.data.js';
</script>

<template>
  <footer class="home-footer">
    <div class="footer-content">
      <p>
        {{ copyright }} ·
        <a href="https://github.com/mermaid-js/mermaid/blob/develop/LICENSE">MIT License</a>
      </p>
      <nav aria-label="Project links">
        <a href="https://github.com/mermaid-js/mermaid">GitHub</a>
        <a href="https://github.com/mermaid-js/mermaid/releases">Releases</a>
        <a href="https://github.com/mermaid-js/mermaid/blob/develop/CONTRIBUTING.md"
          >Contributing</a
        >
      </nav>
    </div>
  </footer>
</template>

<style scoped>
.home-footer {
  margin-top: 24px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 0.85rem;
}

.footer-content,
nav {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px 24px;
}

.footer-content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
  text-align: center;
}

a {
  display: inline-block;
  padding: 4px 0;
  font-weight: 500;
  color: var(--vp-c-text-1);
}

a:hover,
a:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}

@media (min-width: 768px) {
  .footer-content {
    justify-content: space-between;
  }
}
</style>
