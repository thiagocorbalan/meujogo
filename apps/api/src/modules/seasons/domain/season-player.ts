export interface SeasonPlayer {
  readonly id: string
  readonly userId: string | null
  readonly name: string
  readonly nickname: string | null
  readonly avatarKey: string | null
  readonly position: "outfield" | "goalkeeper"
  readonly type: "regular" | "guest"
  readonly status: "active" | "injured" | "inactive"
  readonly elo: number
}
