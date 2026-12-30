// Lower case, without accents, so that "creme" finds "Crème".
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .trim();
}

// % and _ are wildcards in SQL LIKE; this makes them ordinary characters.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}
