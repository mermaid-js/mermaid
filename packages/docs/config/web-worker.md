---
description: 'Render Mermaid diagrams in a Web Worker with a timeout.'
---

# Rendering in a Web Worker with a timeout

::: warning
SSR/DOM-less rendering is currently in beta and may have issues with fonts and non-ASCII text.
:::

For Mermaid v13, the DOM is optional, so it can run in a [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API). This is useful when you are worried about the performance of parsing and rendering diagrams.

- **The page stays responsive.** The parse, layout and render run off the main thread.
- **A render can be stopped.** A slow worker can be stopped with `worker.terminate()`. That stops any diagram that takes too long and frees CPU/memory.

## The worker

The worker renders the diagram it is sent and posts back the SVG and its warnings, or the error.

```js
// mermaid.worker.js
import mermaid from 'mermaid';

self.onmessage = async ({ data: { id, text } }) => {
  try {
    const { svg, warnings } = await mermaid.render(id, text);
    self.postMessage({ svg, warnings: warnings.map(({ code, message }) => ({ code, message })) });
  } catch ({ name, code, message }) {
    self.postMessage({ error: { name, code, message } });
  }
};
```

## The timeout on the page

`renderInWorker` starts a worker for one diagram and ends it when the diagram is done, or when `signal` aborts. [`AbortSignal.timeout()`](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static) gives a signal that aborts after a delay, with a `TimeoutError` as its reason.

::: tip
This is a proof-of-concept.

For real use, you might want to reuse the same worker over multiple mermaid
renders to avoid loading mermaid again.
:::

```js
// render-in-worker.js
export function renderInWorker(id, text, signal = AbortSignal.timeout(5000)) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    // This syntax depends on your bundler
    const worker = new Worker(new URL('./mermaid.worker.js', import.meta.url), { type: 'module' });
    const settle = (error, result) => {
      worker.terminate();
      signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(result);
    };
    function onAbort() {
      settle(signal.reason);
    }
    signal.addEventListener('abort', onAbort);
    worker.onerror = (event) => settle(new Error(event.message));
    worker.onmessage = ({ data: { error, ...result } }) =>
      settle(error && Object.assign(new Error(error.message), error), result);
    worker.postMessage({ id, text });
  });
}
```

To also stop a render that is no longer wanted, for example when the text changes in an editor, combine the timeout with your own signal: `AbortSignal.any([AbortSignal.timeout(3000), controller.signal])`.
