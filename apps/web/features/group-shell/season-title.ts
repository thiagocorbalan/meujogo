/** The API names a season only by the year, and the group can rename it to anything. */
export function seasonTitle(name: string): string {
  return /^temporada/i.test(name) ? name : `Temporada ${name}`
}
