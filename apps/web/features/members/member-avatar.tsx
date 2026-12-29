import type { Member } from "@meujogo/shared"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { hasName, memberName } from "./member-texts"

export function MemberAvatar({ member }: { member: Member }) {
  return (
    <PlayerAvatar
      initials={hasName(member) ? initialsOf(memberName(member)) : ""}
      photo={member.player?.avatarUrl ?? undefined}
    />
  )
}
