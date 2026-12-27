import { describe, expect, it } from "vitest"
import { ForbiddenError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import {
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "./member-errors.js"
import { requireAssignableRole, requireManageable } from "./member-policy.js"
import type { AssignableRole } from "./member.js"

const REFUSALS = {
  forbidden: ForbiddenError,
  protected: OwnerIsProtectedError,
  "only owner": OnlyOwnerManagesAdminsError,
}

type Outcome = keyof typeof REFUSALS | "allowed"

function expectOutcome(work: () => void, outcome: Outcome) {
  if (outcome === "allowed") expect(work).not.toThrow()
  else expect(work).toThrow(REFUSALS[outcome])
}

describe("who removes and unlinks whom (UC-03)", () => {
  it.each<[GroupRole, GroupRole, Outcome]>([
    ["owner", "owner", "protected"],
    ["owner", "admin", "allowed"],
    ["owner", "moderator", "allowed"],
    ["owner", "player", "allowed"],
    ["admin", "owner", "protected"],
    ["admin", "admin", "only owner"],
    ["admin", "moderator", "allowed"],
    ["admin", "player", "allowed"],
    ["moderator", "owner", "forbidden"],
    ["moderator", "admin", "forbidden"],
    ["moderator", "moderator", "forbidden"],
    ["moderator", "player", "forbidden"],
    ["player", "owner", "forbidden"],
    ["player", "admin", "forbidden"],
    ["player", "moderator", "forbidden"],
    ["player", "player", "forbidden"],
  ])("%s on %s: %s", (actor, target, outcome) => {
    expectOutcome(() => requireManageable(actor, target), outcome)
  })
})

describe("who gives which role to whom (UC-03)", () => {
  it.each<[GroupRole, GroupRole, AssignableRole, Outcome]>([
    ["owner", "owner", "admin", "protected"],
    ["owner", "owner", "moderator", "protected"],
    ["owner", "owner", "player", "protected"],
    ["owner", "admin", "admin", "allowed"],
    ["owner", "admin", "moderator", "allowed"],
    ["owner", "admin", "player", "allowed"],
    ["owner", "moderator", "admin", "allowed"],
    ["owner", "moderator", "moderator", "allowed"],
    ["owner", "moderator", "player", "allowed"],
    ["owner", "player", "admin", "allowed"],
    ["owner", "player", "moderator", "allowed"],
    ["owner", "player", "player", "allowed"],
    ["admin", "owner", "admin", "protected"],
    ["admin", "owner", "moderator", "protected"],
    ["admin", "owner", "player", "protected"],
    ["admin", "admin", "admin", "only owner"],
    ["admin", "admin", "moderator", "only owner"],
    ["admin", "admin", "player", "only owner"],
    ["admin", "moderator", "admin", "only owner"],
    ["admin", "moderator", "moderator", "allowed"],
    ["admin", "moderator", "player", "allowed"],
    ["admin", "player", "admin", "only owner"],
    ["admin", "player", "moderator", "allowed"],
    ["admin", "player", "player", "allowed"],
    ["moderator", "owner", "admin", "forbidden"],
    ["moderator", "owner", "moderator", "forbidden"],
    ["moderator", "owner", "player", "forbidden"],
    ["moderator", "admin", "admin", "forbidden"],
    ["moderator", "admin", "moderator", "forbidden"],
    ["moderator", "admin", "player", "forbidden"],
    ["moderator", "moderator", "admin", "forbidden"],
    ["moderator", "moderator", "moderator", "forbidden"],
    ["moderator", "moderator", "player", "forbidden"],
    ["moderator", "player", "admin", "forbidden"],
    ["moderator", "player", "moderator", "forbidden"],
    ["moderator", "player", "player", "forbidden"],
    ["player", "owner", "admin", "forbidden"],
    ["player", "owner", "moderator", "forbidden"],
    ["player", "owner", "player", "forbidden"],
    ["player", "admin", "admin", "forbidden"],
    ["player", "admin", "moderator", "forbidden"],
    ["player", "admin", "player", "forbidden"],
    ["player", "moderator", "admin", "forbidden"],
    ["player", "moderator", "moderator", "forbidden"],
    ["player", "moderator", "player", "forbidden"],
    ["player", "player", "admin", "forbidden"],
    ["player", "player", "moderator", "forbidden"],
    ["player", "player", "player", "forbidden"],
  ])("%s on %s to %s: %s", (actor, target, role, outcome) => {
    expectOutcome(() => requireAssignableRole(actor, target, role), outcome)
  })
})
