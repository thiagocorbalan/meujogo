import { describe, expect, it } from "vitest"
import { firstTeamIn } from "./first-team-in.ts"

describe("firstTeamIn", () => {
  it("is the team of the earliest entry, in any order of the data", () => {
    const first = { teamId: "B", enteredAtS: 0 }
    const second = { teamId: "A", enteredAtS: 300 }

    expect(firstTeamIn([first, second])).toBe("B")
    expect(firstTeamIn([second, first])).toBe("B")
  })

  it("is the one recorded first when the entries are at the same second", () => {
    const one = { teamId: "A", enteredAtS: 60 }
    const other = { teamId: "B", enteredAtS: 60 }

    expect(firstTeamIn([one, other])).toBe("A")
    expect(firstTeamIn([other, one])).toBe("B")
  })

  it("compares the seconds as numbers", () => {
    expect(
      firstTeamIn([
        { teamId: "A", enteredAtS: 100 },
        { teamId: "B", enteredAtS: 20 },
      ])
    ).toBe("B")
  })

  it("does not exist for who did not enter", () => {
    expect(firstTeamIn([])).toBeUndefined()
  })

  it("does not reorder the data received", () => {
    const entries = [
      { teamId: "A", enteredAtS: 300 },
      { teamId: "B", enteredAtS: 0 },
    ]

    firstTeamIn(entries)

    expect(entries.map(({ teamId }) => teamId)).toEqual(["A", "B"])
  })
})
