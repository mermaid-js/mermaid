/**
 * Loads the primary font of the v13 default stack (Arimo 400 & 700, normal & italic; D895)
 * before the first render on dev/e2e pages. Safe in Node unit tests where `document` is absent.
 */
const ARIMO_FACES = [
  '16px Arimo',
  '700 16px Arimo',
  'italic 400 16px Arimo',
  'italic 700 16px Arimo',
] as const;

export async function waitForArimo(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  await Promise.all(ARIMO_FACES.map((face) => document.fonts.load(face)));
  await document.fonts.ready;
}
