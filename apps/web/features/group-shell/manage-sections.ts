/** The sections of the Grupo tab that `/g/[slug]/manage/[section]` answers for. */
export const MANAGE_SECTIONS = [
  { id: "members", title: "Membros", shortcut: "Membros e papéis", icon: "roles" },
  { id: "settings", title: "Configuração", shortcut: "Configuração", icon: "settings" },
  { id: "identity", title: "Identidade", shortcut: "Identidade", icon: "identity" },
  { id: "courts", title: "Quadras", shortcut: "Quadras", icon: "court" },
] as const
