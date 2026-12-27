import type { Member } from "@meujogo/shared"
import { SLUG } from "../players/test-support"

export const MEMBERS_PATH = `/groups/${SLUG}/members`

let created = 0

function nextId(prefix: string): string {
  created += 1
  return `${prefix}-3333-4333-8333-${String(created).padStart(12, "0")}`
}

export function memberOf(fields: Partial<Member>): Member {
  return { id: nextId("33333333"), name: "Igor Matos", role: "player", player: null, ...fields }
}

export function linkedPlayer(name: string, nickname: string | null = null): NonNullable<Member["player"]> {
  return { id: nextId("44444444"), name, nickname, avatarUrl: null }
}
