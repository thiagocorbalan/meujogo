/** The sections of the Grupo tab, each at `/g/[slug]/manage/<id>`. */
export const MANAGE_SECTIONS = [
  { id: "members", shortcut: "Membros e papéis", icon: "roles" },
  { id: "settings", shortcut: "Configuração", icon: "settings" },
  { id: "identity", shortcut: "Identidade", icon: "identity" },
  { id: "courts", shortcut: "Quadras", icon: "court" },
] as const
