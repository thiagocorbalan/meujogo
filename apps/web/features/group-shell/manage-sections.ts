/** The screens at `/g/[slug]/manage/[id]`, in the order of the Grupo tab. */
export const MANAGE_SECTIONS = [
  { id: "players", title: "Jogadores", shortcut: "Jogadores", icon: "group" },
  { id: "members", title: "Membros", shortcut: "Membros e papéis", icon: "roles" },
  { id: "settings", title: "Configuração", shortcut: "Configuração", icon: "settings" },
  { id: "identity", title: "Identidade", shortcut: "Identidade", icon: "identity" },
  { id: "courts", title: "Quadras", shortcut: "Quadras", icon: "court" },
] as const
