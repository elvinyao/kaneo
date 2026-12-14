// Short mark for an assignee at the end of a bar: the first character of a
// Japanese or Chinese family name, otherwise up to two initials.
export function initials(name: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? "";
  if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(first)) {
    return firstChar(first);
  }
  return words
    .slice(0, 2)
    .map((w) => firstChar(w).toUpperCase())
    .join("");
}

// By code point, so a character outside the BMP is not cut in half.
const firstChar = (word: string) => [...word].slice(0, 1).join("");
