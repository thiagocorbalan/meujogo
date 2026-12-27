export function rulesPath(slug: string): string {
  return `/g/${slug}/rules`
}

export function rulesEditPath(slug: string): string {
  return `${rulesPath(slug)}/edit`
}
