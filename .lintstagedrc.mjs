// oxlint reports and does not fix here: some of its fixes are wrong on typed arrays and strings
// (prefer-spread, no-useless-spread), so a fix is a change to review, not to commit unseen.
export default {
  '{packages,tools}/**/*.{ts,js,mts}': [
    'oxlint --quiet --no-error-on-unmatched-pattern',
    'prettier --cache --write',
  ],
  '{*.{ts,js,mjs,json,yaml,yml},**/*.{mjs,json,yaml,yml},!(packages|tools)/**/*.{ts,js}}': [
    'prettier --cache --write',
  ],
};
