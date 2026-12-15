---
'@mermaid-js/core': patch
---

feat: `layout: grid` routes its edges around boxes. A route runs through no node, no group that holds neither of its ends and no group title; parallel and reverse edges get ports and lanes of their own; an edge may start or end on a group; a self-loop carries its label; and routes move off other edges' labels where they can. An edge that has no route rejects the render with `GRID_ROUTE_NOT_FOUND`. A diagram too large for the routing budget is still drawn, with straight routes for the edges left and the warning `GRID_ROUTE_BUDGET_EXHAUSTED`. A route that is left on another edge's label gives the warning `GRID_ROUTE_THROUGH_LABEL`.
