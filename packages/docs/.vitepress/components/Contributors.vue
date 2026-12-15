<script setup lang="ts">
import { ref } from 'vue';
import { contributorHeart } from '../contributorHeart.js';
import { contributors } from '../contributors.js';
import { withSiteBase } from '../theme/siteBase.js';

const { rows, columns } = contributorHeart(contributors);
const enlarged = ref(false);
</script>

<template>
  <button type="button" :aria-pressed="enlarged" @click="enlarged = !enlarged">
    Larger avatars
  </button>
  <div class="contributors" :class="{ enlarged }" :style="{ '--columns': columns }">
    <div
      v-for="{ members, gap } in rows"
      :key="members[0]?.username"
      class="row"
      :style="gap ? { '--gap': gap } : undefined"
    >
      <a
        v-for="({ username, avatar }, index) in members"
        :key="username"
        :class="{ notch: gap && index === members.length / 2 }"
        :href="`https://github.com/${username}`"
        rel="noopener noreferrer"
        :aria-label="`${username} on GitHub`"
        :title="`@${username}`"
      >
        <img loading="lazy" :src="withSiteBase(avatar)" width="40" height="40" :alt="`@${username}`" />
      </a>
    </div>
  </div>
</template>

<style scoped>
.contributors {
  --cell: calc(100% / var(--columns));
  max-width: calc(var(--columns) * 31px);
  margin: 0 auto 24px;
}

.row {
  display: flex;
  justify-content: center;
}

a {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--cell);
  aspect-ratio: 1;
  border-radius: 50%;
}

.notch {
  margin-left: calc(var(--gap) * var(--cell));
}

img {
  width: 88%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 50%;
}

a:is(:hover, :focus-visible) {
  position: relative;
  z-index: 1;
}

a:is(:hover, :focus-visible) img {
  outline: 2px solid var(--accent);
  transform: scale(1.55);
}

button {
  display: none;
}

@media (max-width: 660px) {
  button {
    display: inline-block;
    margin: -8px 0 18px;
    padding: 5px 12px;
    border: 1px solid var(--vp-c-divider);
    border-radius: 18px;
    font-size: 13px;
  }

  button[aria-pressed='true'] {
    color: var(--accent);
    border-color: currentColor;
  }

  .enlarged {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    --cell: 44px;
  }

  .enlarged .row {
    display: contents;
  }

  .enlarged .notch {
    margin: 0;
  }
}
</style>
