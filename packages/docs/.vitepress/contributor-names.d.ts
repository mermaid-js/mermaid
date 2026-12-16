// `contributor-names.json` is written by `pnpm fetch-contributors` and is not in git. This
// tells `tsc` its shape on a checkout that has not built the site yet.
declare module '*/contributor-names.json' {
  const names: string[];
  export default names;
}
