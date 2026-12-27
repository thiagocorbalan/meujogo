const TAB_PATHS = {
  home: "",
  game: "/game",
  ranking: "/ranking",
  group: "/manage",
  profile: "/me",
} as const

export type TabId = keyof typeof TAB_PATHS

const TAB_IDS = Object.keys(TAB_PATHS) as TabId[]

/** The screens outside the path of the tab that owns them. */
const PUSHED_SCREENS = new Map<string, TabId>([["/rules", "group"]])

/** The tab that owns a route below `/g/[slug]`, and whether the route is the tab itself or a screen pushed over it. */
export function locate(segments: string[]): { tab: TabId; isRoot: boolean } {
  const path = segments.length > 0 ? `/${segments[0]}` : ""
  const root = TAB_IDS.find((id) => TAB_PATHS[id] === path)
  return { tab: root ?? PUSHED_SCREENS.get(path) ?? "home", isRoot: root !== undefined && segments.length < 2 }
}

export function tabPath(slug: string, tab: TabId): string {
  return `/g/${slug}${TAB_PATHS[tab]}`
}
