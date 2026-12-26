import type { GroupRole } from "@meujogo/shared"
import { MANAGE_SECTIONS } from "./manage-sections"
import { tabPath } from "./tabs"

export type Shortcut = {
  id: "rules" | "account" | (typeof MANAGE_SECTIONS)[number]["id"]
  title: string
  /** Name of the icon in `@meujogo/ui/icons`. */
  icon: string
  path: string
}

/** What the Grupo tab offers. Everybody reads the whole group, so the role only changes the actions. */
export function groupMenu(slug: string, role: GroupRole): { shortcuts: Shortcut[]; canInvite: boolean } {
  return {
    shortcuts: [
      { id: "rules", title: "Regras", icon: "rules", path: `/g/${slug}/rules` },
      ...MANAGE_SECTIONS.map(({ id, shortcut, icon }) => ({
        id,
        title: shortcut,
        icon,
        path: `${tabPath(slug, "group")}/${id}`,
      })),
      { id: "account", title: "Minha conta", icon: "profile", path: "/account" },
    ],
    canInvite: role === "owner" || role === "admin",
  }
}
