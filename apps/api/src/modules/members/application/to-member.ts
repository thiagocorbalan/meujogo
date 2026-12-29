import { fromFirstVisible } from "@meujogo/shared"
import type { Member } from "../domain/member.js"
import type { MemberRecord } from "./ports/member-repository.js"

// The account sets its own name, without a limit, and everyone in the group receives it.
const MAX_SHOWN_NAME = 200

export function toMember({ accountName, ...member }: MemberRecord): Member {
  return { ...member, name: shownName(accountName) }
}

function shownName(accountName: string): string | null {
  // By code points, so that the cut never splits an emoji.
  const characters = [...fromFirstVisible(accountName)]
  return characters.slice(0, MAX_SHOWN_NAME).join("") || null
}
