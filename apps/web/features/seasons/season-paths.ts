import type { Season } from "@meujogo/shared"

export const closeSeasonPath = (slug: string) => `/g/${slug}/seasons/close`
/** Of the season on the screen; the open one needs no address of its own. */
export const hallOfFamePath = (slug: string, { id, status }: Season) =>
  `/g/${slug}/hall-of-fame${status === "open" ? "" : `?season=${id}`}`
