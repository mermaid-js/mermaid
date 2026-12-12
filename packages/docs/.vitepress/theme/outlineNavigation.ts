import { useEventListener } from '@vueuse/core';
import { getScrollOffset, onContentUpdated } from 'vitepress';
import { nextTick, onBeforeUnmount } from 'vue';

// VitePress owns the active section. Reveal it within the outline without
// scrolling the article or repeatedly overriding manual sidebar scrolling.
function followOutline(container: HTMLElement) {
  let previous: Element | null = null;
  const reveal = () => {
    const active = container.querySelector('.outline-link.active');
    if (previous === active) return;
    previous = active;
    if (!active) {
      container.scrollTop = 0;
      return;
    }
    const link = active.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (link.top < bounds.top) container.scrollTop += link.top - bounds.top;
    else if (link.bottom > bounds.bottom) container.scrollTop += link.bottom - bounds.bottom;
  };
  const observer = new MutationObserver(reveal);
  observer.observe(container, { attributes: true, attributeFilter: ['class'], subtree: true });
  container.scrollTop = 0;
  reveal();
  return () => observer.disconnect();
}

export function useOutlineNavigation() {
  let stopFollowing: (() => void) | undefined;
  let resize: ResizeObserver | undefined;
  const release = () => resize?.disconnect();

  // The initial hash jump can precede the banner, fonts and lazy diagram renders.
  // Correct only the linked heading, and give control back on the first user input.
  function followHeading() {
    release();
    if (!location.hash || history.state?.scrollPosition) return;
    let id: string;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const heading = document.getElementById(id);
    const article = heading?.closest('.VPDoc .content-container');
    if (!heading?.matches('h1,h2,h3,h4,h5,h6') || !article) return;

    resize = new ResizeObserver(() => {
      const inset = parseFloat(getComputedStyle(heading).paddingTop);
      const delta = heading.getBoundingClientRect().top + inset - getScrollOffset();
      if (Math.abs(delta) > 1) window.scrollBy(0, delta);
    });
    resize.observe(article);
  }

  onContentUpdated(async () => {
    stopFollowing?.();
    await nextTick();
    const container = document.querySelector<HTMLElement>('.VPDoc .aside-container');
    if (container) stopFollowing = followOutline(container);
    followHeading();
  });
  useEventListener('hashchange', followHeading);
  useEventListener(['wheel', 'touchstart', 'pointerdown', 'keydown'], release, { passive: true });
  onBeforeUnmount(() => {
    stopFollowing?.();
    release();
  });
}
