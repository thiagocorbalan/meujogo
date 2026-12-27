import type { Venue } from "@meujogo/shared"

export function courtName({ name }: Pick<Venue, "name">): string {
  return name ?? "Quadra sem nome"
}

export const courtsScreenPath = (slug: string) => `/g/${slug}/manage/courts`
