const TAB_PATHS = {
  home: "",
  game: "/game",
  ranking: "/ranking",
  group: "/manage",
  profile: "/me",
} as const

export type TabId = keyof typeof TAB_PATHS

const TAB_BY_SEGMENT = new Map<string, TabId>([
  ["game", "game"],
  ["ranking", "ranking"],
  ["me", "profile"],
  ["manage", "group"],
  ["rules", "group"],
])

/** The tab that owns a route below `/g/[slug]`, and whether the route is the tab itself or a screen pushed over it. */
export function locate(segments: string[]): { tab: TabId; isRoot: boolean } {
  const path = segments.map((segment) => `/${segment}`).join("")
  const tab = TAB_BY_SEGMENT.get(segments[0]) ?? "home"
  return { tab, isRoot: path === TAB_PATHS[tab] }
}

export function tabPath(slug: string, tab: TabId): string {
  return `/g/${slug}${TAB_PATHS[tab]}`
}
