// Bar fills for 作業 options without a saved colour, in option order.
export const WORK_PALETTE = [
  "#5b8def",
  "#f2a33a",
  "#3fb47a",
  "#b06ad9",
  "#e5605a",
  "#2fb3c0",
  "#c9a227",
  "#7c8597",
];
// A bar with no 作業 set.
export const NO_WORK = "#9ca3af";

// Personal colours for people who have not picked one.
const PEOPLE_PALETTE = [
  "#e5484d",
  "#0e9bd8",
  "#2f9e6b",
  "#d6409f",
  "#f76b15",
  "#6e56cf",
  "#12a594",
  "#a18072",
];

export function workColor(
  work: string | null,
  options: readonly string[],
  saved: Readonly<Record<string, string>>,
): string {
  if (!work) return NO_WORK;
  const index = Math.max(options.indexOf(work), 0);
  return saved[work] ?? (WORK_PALETTE[index % WORK_PALETTE.length] as string);
}

// The same default every time for the same person.
export function personColor(
  userId: string,
  saved: Readonly<Record<string, string>>,
): string {
  if (saved[userId]) return saved[userId];
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PEOPLE_PALETTE[hash % PEOPLE_PALETTE.length] as string;
}
