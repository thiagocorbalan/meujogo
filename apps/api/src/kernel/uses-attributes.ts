export type GoalkeeperMode = "fixed" | "per_team" | "none"

/** Without a goalkeeper strategy, goalkeepers are drawn as outfield players. */
export function usesAttributes(
  { position }: { readonly position: "outfield" | "goalkeeper" },
  goalkeeperMode: GoalkeeperMode
): boolean {
  return position === "outfield" || goalkeeperMode === "none"
}
