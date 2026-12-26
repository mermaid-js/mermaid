// `tsc` reads the `.ts` files only. This tells it what a `.vue` import is.
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, unknown>;
  export default component;
}
