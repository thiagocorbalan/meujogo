import type { GroupRole } from "@meujogo/shared"
import { tabPath } from "./tabs"

export type ShortcutId = "rules" | "players" | "members" | "settings" | "identity" | "courts" | "account"

export type Shortcut = {
  id: ShortcutId
  title: string
  /** Name of the icon in `@meujogo/ui/icons`. */
  icon: string
  path: string
}

/** What the Grupo tab offers. Everybody reads the whole group, so the role only changes the actions. */
export function groupMenu(slug: string, role: GroupRole): { shortcuts: Shortcut[]; canInvite: boolean } {
  const manage = tabPath(slug, "group")
  return {
    shortcuts: [
      { id: "rules", title: "Regras", icon: "rules", path: `/g/${slug}/rules` },
      { id: "players", title: "Jogadores", icon: "group", path: `${manage}/players` },
      { id: "members", title: "Membros e papéis", icon: "roles", path: `${manage}/members` },
      { id: "settings", title: "Configuração", icon: "settings", path: `${manage}/settings` },
      { id: "identity", title: "Identidade", icon: "identity", path: `${manage}/identity` },
      { id: "courts", title: "Quadras", icon: "court", path: `${manage}/courts` },
      { id: "account", title: "Minha conta", icon: "profile", path: "/account" },
    ],
    canInvite: role === "owner" || role === "admin",
  }
}
