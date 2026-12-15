<script setup lang="ts">
import { avatarPath } from '../contributors.js';
import { data as team } from '../team.data.js';
import { withSiteBase } from '../theme/siteBase.js';
import Contributors from './Contributors.vue';
import HomeShowcase from './HomeShowcase.vue';

const groups = [
  { id: 'meet-the-team', title: 'Meet the core team', members: team.coreTeam },
  { id: 'emeritus-team', title: 'Emeritus team', members: team.emeritusTeam },
];
</script>

<template>
  <HomeShowcase />

  <div class="community">
    <section v-for="group in groups" :key="group.id" :aria-labelledby="group.id">
      <h2 :id="group.id">{{ group.title }}</h2>
      <a
        v-if="group.id === 'meet-the-team'"
        href="https://github.com/mermaid-js/mermaid/blob/develop/CONTRIBUTING.md"
        class="action"
        >Contribute to Mermaid ↗</a
      >
      <p v-else>Thank you to the former maintainers who helped shape Mermaid.</p>

      <ul class="people">
        <li v-for="member in group.members" :key="member.github">
          <a
            class="profile"
            :href="`https://github.com/${member.github}`"
            :aria-label="`${member.name} on GitHub, @${member.github}`"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img :src="withSiteBase(avatarPath(member.github))" :alt="member.name" loading="lazy" />
            <span class="identity">
              <strong>{{ member.name }}</strong>
              <span v-if="group.id === 'emeritus-team'" class="handle">@{{ member.github }}</span>
            </span>
          </a>
          <div v-if="group.id === 'meet-the-team'" class="handle-row">
            <a
              class="handle"
              :href="`https://github.com/${member.github}`"
              target="_blank"
              rel="noopener noreferrer"
              >@{{ member.github }}</a
            >
            <a
              v-if="member.sponsor"
              class="sponsor"
              :href="member.sponsor"
              :aria-label="`Sponsor ${member.name} on GitHub`"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span class="mdi mdi-heart-outline" aria-hidden="true" />
              <span class="tip" aria-hidden="true">Sponsor on GitHub</span>
            </a>
          </div>
          <div v-if="member.links" class="socials">
            <a
              v-for="link in member.links"
              :key="link.url"
              :href="link.url"
              :aria-label="`${member.name} · ${link.label}`"
              :title="link.label"
              target="_blank"
              rel="noopener noreferrer"
              ><span class="mdi" :class="link.icon" aria-hidden="true"
            /></a>
          </div>
        </li>
      </ul>
    </section>

    <section aria-labelledby="the-team">
      <h2 id="the-team">Contributors</h2>
      <Contributors />
      <a class="action" href="https://discord.gg/sKeNQX4Wtj" rel="noopener noreferrer"
        >Join the community →</a
      >
    </section>
  </div>
</template>

<style scoped>
.community {
  --accent: #c80d54;
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
  text-align: center;
  font-size: 14px;
}

.dark .community {
  --accent: #ff729f;
}

section {
  border-top: 1px solid var(--vp-c-divider);
  padding-top: 36px;
}

section + section {
  margin-top: 36px;
  padding-top: 28px;
}

h2 {
  scroll-margin-top: calc(var(--vp-nav-height) + 24px);
  font-size: clamp(1.2rem, 3vw, 23px);
  font-weight: 650;
  letter-spacing: -0.035em;
  line-height: 1.3;
  margin-bottom: 6px;
}

#meet-the-team {
  font-size: clamp(1.35rem, 4vw, 1.65rem);
}

#the-team {
  margin-bottom: 24px;
}

.action {
  color: var(--accent);
  font-weight: 550;
}

.action:hover {
  text-decoration: underline;
}

p,
.handle,
.socials {
  color: var(--vp-c-text-2);
}

.people {
  --size: 84px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  row-gap: 24px;
  max-width: 980px;
  margin: 28px auto 0;
  list-style: none;
  padding: 0;
  line-height: 1.3;
}

li,
.profile,
.identity {
  display: flex;
  align-items: center;
  flex-direction: column;
  min-width: 0;
}

li {
  width: 20%;
}

.profile {
  gap: 12px;
  max-width: 100%;
  padding-inline: 3px;
}

.profile img {
  flex: none;
  width: var(--size);
  height: var(--size);
  border: 1px solid #8882;
  border-radius: 28%;
  object-fit: cover;
  transform: rotate(-3deg);
}

li:nth-child(even) img {
  transform: rotate(3deg);
}

@media (prefers-reduced-motion: no-preference) {
  .profile img {
    transition: transform 0.16s;
  }

  .profile:hover img {
    transform: scale(1.05);
  }
}

.identity {
  gap: 4px;
  overflow-wrap: anywhere;
}

strong {
  font-size: 15px;
  font-weight: 620;
  letter-spacing: -0.018em;
}

.handle {
  font-size: 12px;
}

.socials {
  display: flex;
  gap: 2px;
}

.socials a {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  font-size: 18px;
  border-radius: 50%;
}

.handle-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 28px;
}

.handle-row .handle {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
}

.handle-row .handle:hover {
  color: var(--accent);
  text-decoration: underline;
}

.sponsor {
  position: relative;
  display: grid;
  place-items: center;
  height: 26px;
  width: 26px;
  margin-right: -5px;
  border-radius: 7px;
  font-size: 16px;
  color: var(--accent);
}

.sponsor:is(:hover, :focus-visible) {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.tip {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 7px 10px;
  background: var(--vp-c-text-1);
  color: var(--vp-c-bg);
  border-radius: 6px;
  white-space: nowrap;
  font: 500 12px/1.4 var(--vp-font-family-base);
  z-index: 5;
  visibility: hidden;
  pointer-events: none;
}

.tip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: var(--vp-c-text-1);
}

.sponsor:is(:hover, :focus-visible) .tip {
  visibility: visible;
}

.profile:hover,
.socials a:hover {
  color: var(--accent);
}

.community :deep(a:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

[aria-labelledby='emeritus-team'] .people {
  --size: 42px;
  max-width: none;
  row-gap: 18px;
  margin-top: 22px;
}

[aria-labelledby='emeritus-team'] img {
  border-radius: 50%;
  transform: none;
}

[aria-labelledby='emeritus-team'] strong {
  font-size: 14px;
}

@media (min-width: 621px) {
  [aria-labelledby='emeritus-team'] li {
    width: 25%;
    gap: 6px;
    padding: 0 8px;
    flex-direction: row;
    text-align: left;
  }

  [aria-labelledby='emeritus-team'] .profile {
    flex-direction: row;
  }

  [aria-labelledby='emeritus-team'] .identity {
    align-items: flex-start;
  }
}

@media (max-width: 1030px) {
  [aria-labelledby='emeritus-team'] li {
    width: 50%;
    justify-content: center;
  }
}

@media (max-width: 860px) {
  li {
    width: 25%;
  }
}

@media (max-width: 620px) {
  .community {
    padding-inline: 16px;
  }

  .people {
    --size: 64px;
  }

  li {
    width: 50%;
  }

  .handle-row {
    min-height: 32px;
  }

  .sponsor {
    width: 30px;
    height: 32px;
  }

  li:nth-child(even) .tip {
    left: auto;
    right: -12px;
    transform: none;
  }

  li:nth-child(even) .tip::after {
    left: auto;
    right: 17px;
  }

  .people strong {
    font-size: 13px;
  }
}

@media (max-width: 370px) {
  [aria-labelledby='emeritus-team'] .handle {
    font-size: 11px;
    letter-spacing: -0.025em;
  }
}
</style>
