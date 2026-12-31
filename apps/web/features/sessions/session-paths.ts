export const newSessionPath = (slug: string) => `/g/${slug}/sessions/new`
export const sessionPath = (slug: string, id: string) => `/g/${slug}/sessions/${id}`
export const attendancePath = (slug: string, id: string) => `${sessionPath(slug, id)}/attendance`
export const setupPath = (slug: string, id: string) => `${sessionPath(slug, id)}/setup`
export const nextMatchPath = (slug: string, id: string) => `${sessionPath(slug, id)}/next`
export const drawPath = (slug: string, id: string) => `${sessionPath(slug, id)}/draw`
export const matchPath = (slug: string, id: string, matchId: string) => `${sessionPath(slug, id)}/matches/${matchId}`
/** The ratings of who played in the session and is not rated yet. */
export const lastSessionRatingsPath = (slug: string, id: string) =>
  `/g/${slug}/manage/players/ratings?filter=last-session&session=${id}`
export const simulationPath = (slug: string) => `/g/${slug}/simulation`
