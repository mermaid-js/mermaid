// Sample two semicircular lobes above a taper. Each row's weight is the
// fraction of the full width occupied by avatars, excluding the notch.
export function contributorHeart<T>(people: readonly T[]) {
  // An empty cache needs no layout. The ratio keeps the heart slightly wider than tall.
  const height = Math.round(Math.sqrt(people.length * 1.35));
  const shoulder = 0.28;
  const weights = Array.from({ length: height }, (_, row) => {
    const y = (row + 0.5) / height;
    return y < shoulder
      ? Math.sqrt(1 - (1 - y / shoulder) ** 2)
      : 1 - ((y - shoulder) / (1 - shoulder)) ** 1.5;
  });

  let remaining = weights.reduce((sum, weight) => sum + weight, 0);
  const width = remaining ? people.length / remaining : 0;
  let start = 0;
  const rows = weights.map((weight, index) => {
    const gap = index + 0.5 < shoulder * height ? Math.round((width * (1 - weight)) / 2) : 0;
    // Keep the lobes symmetric, carrying rounding into the remaining rows.
    const step = gap ? 2 : 1;
    const count = step * Math.round(((people.length - start) * weight) / remaining / step);
    const members = people.slice(start, start + count);
    remaining -= weight;
    start += count;
    return { members, gap };
  });

  const columns = Math.max(1, ...rows.map(({ members, gap }) => members.length + gap));
  return { rows, columns };
}
