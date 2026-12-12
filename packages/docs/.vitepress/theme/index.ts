/* eslint-disable no-console */
import DefaultTheme from 'vitepress/theme';
import Contributors from '../components/Contributors.vue';
import EditorSelectionModal from '../components/EditorSelectionModal.vue';
import HomePage from '../components/HomePage.vue';
import TopBar from '../components/TopBar.vue';
import './custom.css';
import Mermaid from './Mermaid.vue';
import OssHomeHeroNameClipApplier from './OssHomeHeroNameClipApplier.js';
import { getRedirect } from './redirect.js';
import SidebarTools from './SidebarTools.vue';
import Tooltip from './Tooltip.vue';
// @ts-ignore Type not available
import 'uno.css';
import type { EnhanceAppContext } from 'vitepress';
import Theme from 'vitepress/theme';
import { h } from 'vue';
import '../style/main.css';
import { initPlausible } from './plausible.js';

export default {
  ...DefaultTheme,
  Layout() {
    return h(Theme.Layout, null, {
      'home-features-after': () => h(HomePage),
      'home-hero-after': () => h(OssHomeHeroNameClipApplier),
      'sidebar-nav-before': () => h(SidebarTools),
      'doc-before': () => h(TopBar),
      'layout-bottom': () => h(Tooltip),
      'layout-top': () => h(EditorSelectionModal),
    });
  },
  enhanceApp({ app, router, siteData }: EnhanceAppContext) {
    // register global components
    app.component('Mermaid', Mermaid);
    app.component('Contributors', Contributors);

    if (typeof window === 'undefined') return;
    void initPlausible();

    router.onBeforeRouteChange = (to) => {
      try {
        const url = new URL(window.location.origin + to);
        const newPath = getRedirect(url, siteData.value.base);
        if (newPath) {
          console.log(`Redirecting to ${newPath} from ${window.location.toString()}`);
          // router.go isn't loading the ID properly.
          window.location.href = `${siteData.value.base}${newPath}`;
        }
      } catch (e) {
        console.error(e);
      }
    };
  },
};
