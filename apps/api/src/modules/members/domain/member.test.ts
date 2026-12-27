import { describe, expect, it } from "vitest"
import { inListOrder, type Member } from "./member.js"

function member(id: string, extra: Partial<Member> = {}): Member {
  return { id, name: id, role: "player", player: null, ...extra }
}

function idsInOrder(...members: Member[]) {
  return inListOrder(members).map(({ id }) => id)
}

describe("inListOrder", () => {
  it("goes from the owner to the players", () => {
    expect(
      idsInOrder(
        member("a", { role: "player" }),
        member("b", { role: "moderator" }),
        member("c", { role: "owner" }),
        member("d", { role: "admin" })
      )
    ).toEqual(["c", "d", "b", "a"])
  })

  it("goes by name inside a role, whatever the case and the accents", () => {
    expect(
      idsInOrder(
        member("1", { name: "Zeca" }),
        member("2", { name: "bruno" }),
        member("3", { name: "Álvaro" }),
        member("4", { name: "Caio" })
      )
    ).toEqual(["3", "2", "4", "1"])
  })

  it("uses the name of the player when the account has none, and leaves the unnamed last", () => {
    const player = { id: "p", name: "Bruno", nickname: "Ana", avatarKey: null }
    expect(
      idsInOrder(
        member("1", { name: null }),
        member("2", { name: "Caio" }),
        member("3", { name: null, player }),
        member("4", { name: "Ana" })
      )
    ).toEqual(["4", "3", "2", "1"])
  })

  it("does not change with the order of the rows when the names repeat", () => {
    const [a, b] = [member("a", { name: "Ana" }), member("b", { name: "Ana" })]
    expect(idsInOrder(a, b)).toEqual(["a", "b"])
    expect(idsInOrder(b, a)).toEqual(["a", "b"])
  })
})
