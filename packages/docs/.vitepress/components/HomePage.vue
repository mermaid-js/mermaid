<script setup lang="ts">
import { withSiteBase } from '../theme/siteBase.js';
import { VPTeamMembers } from 'vitepress/theme';
import { teamMembers } from '../contributors';
import HomeShowcase from './HomeShowcase.vue';

const members = teamMembers.map((member) => ({ ...member, avatar: withSiteBase(member.avatar) }));
</script>

<template>
  <HomeShowcase />

  <div class="content">
    <div class="content-container">
      <main class="main">
        <div class="vp-doc" flex flex-col items-center mt-6>
          <h2 id="meet-the-team" op50 font-normal p="t-8 b-2">Meet The Team</h2>
          <div w-full p-10>
            <VPTeamMembers size="small" :members="members" />
          </div>
          <h2 id="the-team" op50 font-normal pt-5 pb-2>Contributors</h2>
          <p text-lg max-w-200 text-center leading-7>
            <Contributors />
            <br />
            <a href="https://discord.gg/sKeNQX4Wtj" rel="noopener noreferrer">Join the community</a>
            and get involved!
          </p>
        </div>
      </main>
    </div>
  </div>
</template>
