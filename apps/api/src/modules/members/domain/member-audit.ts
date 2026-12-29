import type { GroupRole } from "../../../kernel/group-role.js"

/** Never a name or an e-mail: the log outlives the account. */
export type MemberAuditEntry =
  | {
      readonly action: "member_role_changed"
      readonly targetId: string
      readonly data: {
        readonly userId: string
        readonly from: GroupRole
        readonly to: GroupRole
      }
    }
  | {
      readonly action: "member_removed"
      readonly targetId: string
      readonly data: {
        readonly userId: string
        readonly role: GroupRole
        readonly playerId: string | null
      }
    }
  | {
      readonly action: "player_unlinked"
      readonly targetId: string
      readonly data: { readonly userId: string; readonly playerId: string }
    }
  | {
      readonly action: "ownership_transferred"
      readonly targetId: string
      readonly data: { readonly userId: string }
    }
