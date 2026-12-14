import { useEventListener, useMutationObserver, useResizeObserver } from '@vueuse/core';
import { getScrollOffset, onContentUpdated } from 'vitepress';
import { nextTick, onBeforeUnmount, shallowRef } from 'vue';

function placeMarker(container: HTMLElement) {
  const marker = container.querySelector<HTMLElement>('.VPDocAsideOutline .outline-marker');
  const active = container.querySelector<HTMLElement>('.VPDocAsideOutline .outline-link.active');
  const parent = marker?.parentElement;
  if (!marker || !active || !parent) return;
  const style = getComputedStyle(active);
  const y =
    active.getBoundingClientRect().top -
    parent.getBoundingClientRect().top -
    parent.clientTop +
    parseFloat(style.paddingTop);
  marker.style.setProperty('--outline-marker-y', `${y}px`);
  marker.style.setProperty('--outline-marker-height', style.lineHeight);
  if (!marker.hasAttribute('data-placed')) {
    requestAnimationFrame(() => marker.setAttribute('data-placed', ''));
  }
}

export function useOutlineNavigation() {
  const outlineContainer = shallowRef<HTMLElement | null>(null);
  const outlineList = shallowRef<HTMLElement | null>(null);
  const articleContainer = shallowRef<HTMLElement | null>(null);
  const targetHeading = shallowRef<HTMLElement | null>(null);
  let previousActive: Element | null = null;

  const revealOutline = () => {
    const container = outlineContainer.value;
    if (!container) return;
    placeMarker(container);
    const active = container.querySelector('.outline-link.active');
    if (previousActive === active) return;
    previousActive = active;
    if (!active) {
      container.scrollTop = 0;
      return;
    }
    const link = active.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (link.top < bounds.top) container.scrollTop += link.top - bounds.top;
    else if (link.bottom > bounds.bottom) container.scrollTop += link.bottom - bounds.bottom;
  };

  useMutationObserver(outlineContainer, revealOutline, {
    attributes: true,
    attributeFilter: ['class'],
    subtree: true,
  });

  useResizeObserver(outlineList, () => {
    if (outlineContainer.value) placeMarker(outlineContainer.value);
  });

  const release = () => {
    articleContainer.value = null;
    targetHeading.value = null;
  };

  useResizeObserver(articleContainer, () => {
    const heading = targetHeading.value;
    if (!heading) return;
    const inset = parseFloat(getComputedStyle(heading).paddingTop);
    const delta = heading.getBoundingClientRect().top + inset - getScrollOffset();
    if (Math.abs(delta) > 1) window.scrollBy(0, delta);
  });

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
    const article = heading?.closest<HTMLElement>('.VPDoc .content-container');
    if (!heading?.matches('h1,h2,h3,h4,h5,h6') || !article) return;
    targetHeading.value = heading;
    articleContainer.value = article;
  }

  onContentUpdated(async () => {
    await nextTick();
    previousActive = null;
    outlineContainer.value = document.querySelector<HTMLElement>('.VPDoc .aside-container');
    outlineList.value =
      outlineContainer.value?.querySelector<HTMLElement>('.VPDocAsideOutline nav') ?? null;
    if (outlineContainer.value) {
      outlineContainer.value.scrollTop = 0;
      revealOutline();
    }
    followHeading();
  });

  useEventListener('hashchange', followHeading);
  useEventListener(['wheel', 'touchstart', 'pointerdown', 'keydown'], release, { passive: true });
  onBeforeUnmount(() => {
    outlineContainer.value = null;
    outlineList.value = null;
    release();
  });
}
