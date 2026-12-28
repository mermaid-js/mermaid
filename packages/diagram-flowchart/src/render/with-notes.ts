/** The drawing with notes, for what is loaded apart from a render: text output and the specs. */
import { notesDrawing } from './notes.ts';
import { prepare } from './prepare.ts';
import { layoutFlowchart, renderFlowchart } from './render.ts';

export const { layout: layoutWithNotes, render: renderWithNotes } = notesDrawing(
  layoutFlowchart,
  renderFlowchart,
  prepare
);
