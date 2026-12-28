import { FIRST_DIAGRAM_KIND } from '@mermaid-js/core/parser-kit';

export const T = {
  Header: FIRST_DIAGRAM_KIND,
  Node: FIRST_DIAGRAM_KIND + 1,
  Title: FIRST_DIAGRAM_KIND + 2,
  AccTitle: FIRST_DIAGRAM_KIND + 3,
  AccDescr: FIRST_DIAGRAM_KIND + 4,
  Staff: FIRST_DIAGRAM_KIND + 5,
} as const;
