import { describe, expect, it } from "vitest"
import type { GroupSummary } from "../domain/group.js"
import { ListMyGroups } from "./list-my-groups.js"

const racha: GroupSummary = {
  id: "group_1",
  slug: "racha",
  name: "Racha",
  role: "player",
  emblemUrl: null,
  accentColor: null,
}

describe("ListMyGroups (RN-002)", () => {
  it("lists only the groups of the account", async () => {
    const byMember: Record<string, GroupSummary[]> = { user_1: [racha] }
    const groups = {
      listByMember: async (userId: string) => byMember[userId] ?? [],
    }

    await expect(new ListMyGroups(groups).execute("user_1")).resolves.toEqual([
      racha,
    ])
    await expect(new ListMyGroups(groups).execute("user_2")).resolves.toEqual(
      []
    )
  })
})
