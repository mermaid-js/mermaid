/**
 * Loads the first font of the v13 default stack (Arimo 400 & 700, normal & italic; D895) and of
 * the redux themes' stack (Recursive Variable 400 & 600; D914) before the first render on dev/e2e
 * pages. Safe in Node unit tests where `document` is absent.
 */
const FONT_FACES = [
  '16px Arimo',
  '700 16px Arimo',
  'italic 400 16px Arimo',
  'italic 700 16px Arimo',
  '16px "Recursive Variable"',
  '600 16px "Recursive Variable"',
] as const;

export async function waitForFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  await Promise.all(FONT_FACES.map((face) => document.fonts.load(face)));
  await document.fonts.ready;
}
