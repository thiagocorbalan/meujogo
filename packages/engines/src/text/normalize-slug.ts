/**
 * Lower case without accents, with a single hyphen in place of everything else.
 * Empty when the text has no letter or number to keep.
 */
export function normalizeSlug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}
