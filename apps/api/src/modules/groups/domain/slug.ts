const MAX_SLUG_LENGTH = 50
const FALLBACK_SLUG = "grupo"
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** The first choice of address for a group, from its normalized name. */
export function baseSlug(normalizedName: string): string {
  const slug = normalizedName.slice(0, MAX_SLUG_LENGTH).replace(/-$/, "")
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
