import { describe, expect, it } from "vitest"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupDetail } from "../domain/group.js"
import { GetGroup } from "./get-group.js"

const access: GroupAccess = {
  groupId: "group_1",
  slug: "racha",
  memberId: "member_1",
  role: "player",
}

describe("GetGroup", () => {
  it("returns the detail of the authorized group, with its enabled flags (RN-201)", async () => {
    const detailOf = ({ groupId, slug, role }: GroupAccess): GroupDetail => ({
      id: groupId,
      slug,
      name: "Racha",
      role,
      emblemKey: null,
      accentColor: null,
      season: { id: "season_1", name: "2026", startsOn: "2026-12-26" },
    })
    const groups = {
      findDetail: async (received: GroupAccess) => detailOf(received),
    }

    const flags = {
      listEnabled: async (groupId: string) => [`flag_of_${groupId}`],
    }

    await expect(new GetGroup(groups, flags).execute(access)).resolves.toEqual({
      ...detailOf(access),
      enabledFlags: ["flag_of_group_1"],
    })
  })
})
