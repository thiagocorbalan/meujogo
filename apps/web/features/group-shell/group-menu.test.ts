import { describe, expect, test } from "vitest"
import { groupMenu } from "./group-menu"
import { ROLES } from "./testing"

describe("groupMenu", () => {
  test.each(ROLES)("RN-001: gives the role %s the same shortcuts, in the same order", (role) => {
    expect(groupMenu("racha", role).shortcuts.map(({ title, path }) => [title, path])).toEqual([
      ["Regras", "/g/racha/rules"],
      ["Jogadores", "/g/racha/manage/players"],
      ["Membros e papéis", "/g/racha/manage/members"],
      ["Configuração", "/g/racha/manage/settings"],
      ["Identidade", "/g/racha/manage/identity"],
      ["Quadras", "/g/racha/manage/courts"],
      ["Minha conta", "/account"],
    ])
  })

  test.each([
    ["owner", true],
    ["admin", true],
    ["moderator", false],
    ["player", false],
  ] as const)("RN-001: %s can invite: %s", (role, canInvite) => {
    expect(groupMenu("racha", role).canInvite).toBe(canInvite)
  })
})
