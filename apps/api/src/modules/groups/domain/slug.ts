const MAX_SLUG_LENGTH = 50
const FALLBACK_SLUG = "grupo"
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, "")
  return slug || FALLBACK_SLUG
}

export function isSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

export function firstFreeSlug(
  base: string,
  taken: ReadonlySet<string>
): string {
  let slug = base
  for (let suffix = 2; taken.has(slug); suffix += 1) {
    slug = `${base}-${suffix}`
  }
  return slug
}
