type Claim = { readonly userId: string; readonly playerId: string }

/** Never the token, a name or an e-mail: the log outlives them. */
export type InviteAuditEntry =
  | {
      readonly action: "invite_generated"
      /** The group itself: an invite has no id. */
      readonly targetId: string
      readonly data: Readonly<Record<string, never>>
    }
  | {
      readonly action: "member_joined" | "player_claimed" | "join_approved"
      readonly targetId: string
      readonly data: Claim
    }
  | {
      readonly action: "join_declined"
      readonly targetId: string
      readonly data: {
        readonly userId: string
        /** `null` when the person asked to join as someone new. */
        readonly playerId: string | null
      }
    }
