import type { PlayerOrigin } from "./squad.ts"

export interface ExchangeInSquad {
  readonly kind: "temporary" | "permanent" | "injury"
  /** The one that who leaves was playing for. */
  readonly teamId: string
  readonly leaving: {
    readonly playerId: string
    /** Null for a guest without a team. */
    readonly teamId: string | null
  }
  readonly entering: {
    readonly playerId: string
    readonly origin: PlayerOrigin
  } | null
}

export type SquadMove =
  | {
      readonly playerId: string
      readonly to: "team"
      readonly teamId: string
    }
  /** After everyone who waits. */
  | { readonly playerId: string; readonly to: "queue" }
  | { readonly playerId: string; readonly to: "injured" }

/** What an exchange changes in the teams and in the queue, in the order to be done. */
export function squadMovesOf({
  kind,
  teamId,
  leaving,
  entering,
}: ExchangeInSquad): SquadMove[] {
  const isOfTheTeam = leaving.teamId === teamId
  const departure = departureOf(kind, leaving.playerId, entering?.origin)
  // Who comes back never left the team.
  if (!entering || entering.origin.from === "team_on_field") return departure

  const { playerId, origin } = entering
  // The place in the team is of who left before, and not of the guest.
  const staysInTeam = kind !== "temporary" && isOfTheTeam
  if (staysInTeam) return [{ playerId, to: "team", teamId }, ...departure]
  return origin.from === "group"
    ? [{ playerId, to: "queue" }, ...departure]
    : departure
}

function departureOf(
  kind: ExchangeInSquad["kind"],
  playerId: string,
  origin: PlayerOrigin | undefined
): SquadMove[] {
  switch (kind) {
    case "temporary":
      return []
    case "injury":
      return [{ playerId, to: "injured" }]
    case "permanent":
      return [
        origin?.from === "team"
          ? { playerId, to: "team", teamId: origin.teamId }
          : { playerId, to: "queue" },
      ]
  }
}
