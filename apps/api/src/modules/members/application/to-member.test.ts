import { describe, expect, it } from "vitest"
import { toMember } from "./to-member.js"

const nameOf = (accountName: string) =>
  toMember({ id: "m", accountName, role: "player", player: null }).name

describe("toMember", () => {
  it("keeps an ordinary name and the rest of the member", () => {
    const player = { id: "p", name: "Igor", nickname: null, avatarKey: null }
    expect(
      toMember({ id: "m", accountName: "Igor Souza", role: "admin", player })
    ).toEqual({ id: "m", name: "Igor Souza", role: "admin", player })
  })

  it.each(["", "  ", "\u200b", "\u200b".repeat(300)])(
    "answers null for the account name %j, which shows nothing",
    (accountName) => {
      expect(nameOf(accountName)).toBeNull()
    }
  )

  it("cuts the name at 200 characters", () => {
    expect(nameOf("a".repeat(200))).toBe("a".repeat(200))
    expect(nameOf("a".repeat(90_000))).toBe("a".repeat(200))
  })

  it("counts an emoji as one character and never splits it", () => {
    expect(nameOf("⚽🟡".repeat(100))).toBe("⚽🟡".repeat(100))
    expect(nameOf(`${"a".repeat(199)}🟡🟡`)).toBe(`${"a".repeat(199)}🟡`)
  })

  it("does not spend the limit on what is invisible at the start", () => {
    expect(nameOf(`${"\u200b".repeat(300)}Igor`)).toBe("Igor")
  })
})
