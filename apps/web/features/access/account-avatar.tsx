import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { initialsOf } from "@meujogo/ui/lib/initials"
import type { Account } from "./resolve-redirect"

/** For the way into "Minha conta". */
export function AccountAvatar({ account }: { account: Account }) {
  return <PlayerAvatar initials={initialsOf(account.name || account.email)} photo={account.image ?? undefined} size={32} />
}
