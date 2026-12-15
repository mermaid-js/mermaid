export default {
  '{packages,tools}/**/*.{ts,js,mts}': [
    'eslint --quiet --cache --cache-strategy content --cache-location node_modules/.cache/eslint/staged --fix',
    'prettier --cache --write',
  ],
  '{*.{ts,js,mjs,json,yaml,yml},**/*.{mjs,json,yaml,yml},!(packages|tools)/**/*.{ts,js}}': [
    'prettier --cache --write',
  ],
};
