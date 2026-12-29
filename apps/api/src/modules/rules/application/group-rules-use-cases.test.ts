import { beforeEach, describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { writtenRules, type GroupRules } from "../domain/group-rules.js"
import { RulesBusyError } from "../domain/rules-errors.js"
import { GetGroupRules } from "./get-group-rules.js"
import { MarkGroupRulesSeen } from "./mark-group-rules-seen.js"
import type {
  EditorRef,
  GroupRulesRepository,
  MemberRef,
  RulesInEdition,
} from "./ports/group-rules-repository.js"
import { SaveGroupRules } from "./save-group-rules.js"

const ANA = { groupId: "group_1", memberId: "ana", userId: "user_ana" }
const PEDRO = { groupId: "group_1", memberId: "pedro" }
const STRANGER = { groupId: "group_2", memberId: "pedro" }
const NOW = new Date("2026-12-27T12:00:00Z")

/** One group, "group_1"; any other group is empty. */
class FakeGroupRules implements GroupRulesRepository {
  rules: GroupRules | null = null
  updatedBy: string | null = null
  isBusy = false
  roles = new Map<string, GroupRole>([
    ["ana", "admin"],
    ["pedro", "player"],
  ])
  seen = new Map<string, number>()

  given(version: number) {
    this.rules = { contentMd: `Versão ${version}`, version, updatedAt: NOW }
  }

  givenCleared(version: number) {
    this.rules = { contentMd: "", version, updatedAt: NOW }
  }

  async find(member: MemberRef) {
    if (!this.roleOf(member)) throw new NotFoundError()
    return {
      rules: writtenRules(this.rules),
      seenVersion: this.seen.get(member.memberId) ?? null,
    }
  }

  async edit<Result>(
    editor: EditorRef,
    work: (rules: RulesInEdition) => Promise<Result>
  ) {
    if (this.isBusy) throw new RulesBusyError()
    return work({
      editorRole: this.roleOf(editor),
      save: async (contentMd) => {
        const version = (this.rules?.version ?? 0) + 1
        this.rules = { contentMd, version, updatedAt: NOW }
        this.updatedBy = editor.userId
        this.seen.set(editor.memberId, version)
        return this.rules
      },
      clear: async () => {
        if (!writtenRules(this.rules)) return
        this.givenCleared((this.rules?.version ?? 0) + 1)
        this.updatedBy = editor.userId
      },
    })
  }

  async markSeen({ memberId }: MemberRef, version: number) {
    this.seen.set(memberId, version)
  }

  private roleOf({ groupId, memberId }: MemberRef): GroupRole | null {
    return groupId === "group_1" ? (this.roles.get(memberId) ?? null) : null
  }
}

let repository: FakeGroupRules

beforeEach(() => {
  repository = new FakeGroupRules()
})

describe("GetGroupRules (UC-33, RN-017)", () => {
  const get = (member: MemberRef) =>
    new GetGroupRules(repository).execute(member)

  it("has nothing to see in a group without rules", async () => {
    await expect(get(PEDRO)).resolves.toEqual({
      rules: null,
      hasUnseenVersion: false,
    })
  })

  it.each([
    [null, true],
    [2, true],
    [3, false],
  ])("with version 3 and %s seen, tells unseen: %s", async (seen, unseen) => {
    repository.given(3)
    if (seen) repository.seen.set("pedro", seen)

    await expect(get(PEDRO)).resolves.toEqual({
      rules: { contentMd: "Versão 3", version: 3, updatedAt: NOW },
      hasUnseenVersion: unseen,
    })
  })

  it.each([null, 1, 2])(
    "has nothing to see once the rules were cleared, with %s seen",
    async (seen) => {
      repository.givenCleared(2)
      if (seen) repository.seen.set("pedro", seen)

      await expect(get(PEDRO)).resolves.toEqual({
        rules: null,
        hasUnseenVersion: false,
      })
    }
  )

  it("does not answer who is outside the group", async () => {
    repository.given(3)

    await expect(get(STRANGER)).rejects.toThrow(NotFoundError)
  })
})

describe("SaveGroupRules (UC-33, RN-016)", () => {
  const save = (editor: EditorRef, contentMd = "Novas") =>
    new SaveGroupRules(repository).execute(editor, contentMd)

  it.each(["admin", "owner"] as const)(
    "raises the version for the %s, with nothing left to see",
    async (role) => {
      repository.given(3)
      repository.roles.set("ana", role)

      await expect(save(ANA)).resolves.toEqual({
        rules: { contentMd: "Novas", version: 4, updatedAt: NOW },
        hasUnseenVersion: false,
      })
      expect(repository.updatedBy).toBe("user_ana")
    }
  )

  it("leaves the group without rules when the text is empty", async () => {
    repository.given(3)

    await expect(save(ANA, "")).resolves.toEqual({
      rules: null,
      hasUnseenVersion: false,
    })
    expect(repository.rules).toMatchObject({ contentMd: "", version: 4 })
    expect(repository.updatedBy).toBe("user_ana")
  })

  it.each(["moderator", "player"] as const)(
    "refuses who became %s before the lock",
    async (role) => {
      repository.given(3)
      repository.roles.set("ana", role)

      await expect(save(ANA)).rejects.toThrow(ForbiddenError)
      await expect(save(ANA, "")).rejects.toThrow(ForbiddenError)
      expect(repository.rules).toMatchObject({
        contentMd: "Versão 3",
        version: 3,
      })
    }
  )

  it("does not find who left the group before the lock", async () => {
    repository.roles.delete("ana")

    await expect(save(ANA)).rejects.toThrow(NotFoundError)
    expect(repository.rules).toBeNull()
  })

  it("passes on that the rules are busy", async () => {
    repository.isBusy = true

    await expect(save(ANA)).rejects.toThrow(RulesBusyError)
  })
})

describe("MarkGroupRulesSeen (RN-017)", () => {
  it("marks the version for that member only", async () => {
    repository.given(3)

    await new MarkGroupRulesSeen(repository).execute(PEDRO, 3)

    expect([...repository.seen]).toEqual([["pedro", 3]])
  })
})
