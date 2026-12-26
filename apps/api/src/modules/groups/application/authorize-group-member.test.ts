import { describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { AuthorizeGroupMember } from "./authorize-group-member.js"
import type { GroupMembershipReader } from "./ports/group-membership-reader.js"

class FakeMembershipReader implements GroupMembershipReader {
  readonly received: { slug: string; userId: string }[] = []
  constructor(private readonly access: GroupAccess | null) {}

  async findActive(input: { slug: string; userId: string }) {
    this.received.push(input)
    return this.access
  }
}

function memberWith(role: GroupRole): GroupAccess {
  return { groupId: "group_1", slug: "racha", memberId: "member_1", role }
}

function authorize(access: GroupAccess | null, minimumRole: GroupRole) {
  return new AuthorizeGroupMember(new FakeMembershipReader(access)).execute({
    slug: "racha",
    userId: "user_1",
    minimumRole,
  })
}

describe("AuthorizeGroupMember (RN-001, RN-002)", () => {
  it("hides the group from who has no active membership", async () => {
    await expect(authorize(null, "player")).rejects.toBeInstanceOf(
      NotFoundError
    )
  })

  it("refuses a role below the minimum", async () => {
    await expect(
      authorize(memberWith("moderator"), "admin")
    ).rejects.toBeInstanceOf(ForbiddenError)
  })

  it.each(["admin", "owner"] as const)(
    "lets %s through a route for admin",
    async (role) => {
      await expect(authorize(memberWith(role), "admin")).resolves.toEqual(
        memberWith(role)
      )
    }
  )

  it.each(["\u0000", "a\u0000b"])(
    "answers not found to the impossible slug %j without reading",
    async (slug) => {
      const memberships = new FakeMembershipReader(memberWith("owner"))

      await expect(
        new AuthorizeGroupMember(memberships).execute({
          slug,
          userId: "user_1",
          minimumRole: "player",
        })
      ).rejects.toBeInstanceOf(NotFoundError)
      expect(memberships.received).toEqual([])
    }
  )

  it("looks for the membership of that account in that group", async () => {
    const memberships = new FakeMembershipReader(memberWith("player"))

    await new AuthorizeGroupMember(memberships).execute({
      slug: "racha",
      userId: "user_1",
      minimumRole: "player",
    })

    expect(memberships.received).toEqual([{ slug: "racha", userId: "user_1" }])
  })
})
