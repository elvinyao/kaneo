type Span = { id: string; start: number; end: number };

// Two bars share a day; tasks in one row may not.
export const overlaps = (a: Span, b: Span) =>
  a.start <= b.end && b.start <= a.end;

// Which row each bar sits in. A saved row is kept unless a bar already there
// overlaps (dates edited outside the gantt): then the bar drops to the first
// row below where it fits, for display only. Bars with no saved row (made on
// the board) take the first row where they fit. Empty rows close up.
export function arrange(
  bars: readonly Span[],
  saved: Readonly<Record<string, number>>,
): Map<string, number> {
  const placed: Span[][] = [];
  const at = new Map<string, number>();
  const fits = (row: number, bar: Span) =>
    !(placed[row] ?? []).some((other) => overlaps(other, bar));
  const put = (bar: Span, from: number) => {
    let row = from;
    while (!fits(row, bar)) row++;
    (placed[row] ??= []).push(bar);
    at.set(bar.id, row);
  };

  const known = bars
    .filter((b) => saved[b.id] !== undefined)
    .sort(
      (a, b) =>
        (saved[a.id] as number) - (saved[b.id] as number) || a.start - b.start,
    );
  for (const bar of known) put(bar, saved[bar.id] as number);
  const unknown = bars
    .filter((b) => saved[b.id] === undefined)
    .sort((a, b) => a.start - b.start);
  for (const bar of unknown) put(bar, 0);

  const used = [...new Set(at.values())].sort((a, b) => a - b);
  const compact = new Map(used.map((row, index) => [row, index]));
  return new Map([...at].map(([id, row]) => [id, compact.get(row) as number]));
}

// Rows in use: one more than the last.
export const rowCount = (rows: Iterable<number>) => Math.max(-1, ...rows) + 1;
