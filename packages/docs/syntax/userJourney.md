---
description: 'Map the steps users take to complete a task, grouped into sections and scored by satisfaction for each actor.'
---

# User Journey Diagram

> User journeys describe at a high level of detail exactly what steps different users take to complete a specific task within a system, application or website. This technique shows the current (as-is) user workflow, and reveals areas of improvement for the to-be workflow. (Wikipedia)

Mermaid can render user journey diagrams:

```mermaid-example
journey
    title My working day
    section Go to work
      Make tea: 5: Me
      Go upstairs: 3: Me
      Do work: 1: Me, Cat
    section Go home
      Go downstairs: 5: Me
      Sit down: 5: Me
```

Use `<br>` to split a title across lines, as in `title My working day<br>at home`.
The sections move down if the title needs more room.

Each user journey is split into sections, these describe the part of the task
the user is trying to complete.

Tasks syntax is `Task name: <score>: <comma separated list of actors>`

A score is a number from 0 to 5, inclusive.
Mermaid draws scores outside this range at the nearest end of the scale.
For example, `Do it: 9: Me` places the face at 5. A nonnumeric score places it at 3.
Mermaid issues one `JOURNEY_SCORE` warning that points to the first invalid score and lists the others in `related`.
