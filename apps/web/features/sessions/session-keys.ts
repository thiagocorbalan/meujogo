/** Here because what changes a player, which the sessions read, also makes them old. */
export const sessionsKey = (slug: string) => ["groups", slug, "sessions"] as const
/** What the keys of the rankings of all the sessions start with. */
export const dayRankingsKey = (slug: string) => [...sessionsKey(slug), "ranking"] as const
export const dayRankingKey = (slug: string, id: string) => [...dayRankingsKey(slug), id] as const
