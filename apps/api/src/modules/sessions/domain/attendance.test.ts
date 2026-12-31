import { describe, expect, it } from "vitest"
import type { DomainError } from "../../../kernel/domain-error.js"
import {
  answerDeadlineOf,
  carryOver,
  leavesTeam,
  answerInGoal,
  resolveAttendance,
  shownStatusOf,
  isOffered,
  type AttendancePlayer,
  type AttendanceActor,
  type AttendanceRequest,
  type AttendanceSession,
} from "./attendance.js"

const STARTS_AT = new Date("2026-12-29T23:00:00Z")
const DEADLINE = new Date("2026-12-29T22:45:00Z")
const EARLY = new Date("2026-12-29T15:00:00Z")
const LATE = new Date("2026-12-29T22:50:00Z")

const PREPARING: AttendanceSession = {
  status: "preparing",
  startsAt: STARTS_AT,
  goalkeeperMode: "fixed",
  goalkeeperLimit: 2,
}
const DRAWN: AttendanceSession = { ...PREPARING, status: "drawn" }
const IN_PROGRESS: AttendanceSession = { ...PREPARING, status: "in_progress" }

const PLAYER: AttendancePlayer = {
  position: "outfield",
  registration: "active",
  answer: null,
  teamId: null,
}

interface Case {
  player?: Partial<AttendancePlayer>
  session?: AttendanceSession
  now?: Date
  otherGoalkeepers?: number
  isOnField?: boolean
}

function resolve(
  actor: "self" | "operator",
  request: AttendanceRequest,
  {
    player,
    session = PREPARING,
    now = EARLY,
    otherGoalkeepers = 0,
    isOnField = false,
  }: Case = {}
) {
  try {
    return resolveAttendance({
      actor,
      request,
      now,
      session,
      player: { ...PLAYER, ...player },
      otherGoalkeepers,
      isOnField,
    })
  } catch (error) {
    return (error as DomainError).code
  }
}

const became = (
  answer: string | null,
  registration: string = "active"
): object => ({ answer, registration })

describe("answering for the first time (RN-033)", () => {
  it.each(["self", "operator"] as const)(
    "%s goes, even after the deadline",
    (actor) => {
      expect(resolve(actor, "confirm", { now: LATE })).toEqual(
        became("confirmed")
      )
      expect(resolve(actor, "decline", { now: LATE })).toEqual(
        became("declined")
      )
    }
  )

  it.each(["self", "operator"] as const)(
    "%s goes to the queue once the teams are drawn",
    (actor) => {
      expect(resolve(actor, "confirm", { session: DRAWN })).toEqual(
        became("queued")
      )
    }
  )

  it("is only of the operator once the game started, to include who is late (RN-047)", () => {
    expect(resolve("self", "confirm", { session: IN_PROGRESS })).toBe(
      "session_already_started"
    )
    expect(resolve("operator", "confirm", { session: IN_PROGRESS })).toEqual(
      became("queued")
    )
    expect(resolve("operator", "queue", { session: IN_PROGRESS })).toEqual(
      became("queued")
    )
    expect(resolve("operator", "decline", { session: IN_PROGRESS })).toBe(
      "invalid_transition"
    )
  })
})

describe("giving up", () => {
  it.each(["confirmed", "queued"] as const)(
    "takes a %s out until the first match, even after the deadline",
    (answer) => {
      for (const actor of ["self", "operator"] as const) {
        for (const session of [PREPARING, DRAWN]) {
          expect(
            resolve(actor, "decline", {
              player: {
                answer,
                teamId: answer === "confirmed" ? "blue" : null,
              },
              session,
              now: LATE,
            })
          ).toEqual(became("declined"))
        }
      }
    }
  )

  it.each([
    ["who is queued", { answer: "queued" }, became("declined")],
    [
      "an available goalkeeper",
      { answer: "confirmed", position: "goalkeeper" },
      became("declined"),
    ],
    [
      "who is in a team",
      { answer: "confirmed", teamId: "blue" },
      "invalid_transition",
    ],
  ] as const)(
    "of %s, in progress, is up to the operator",
    (_who, player, expected) => {
      const given = { player, session: IN_PROGRESS }

      expect(resolve("operator", "decline", given)).toEqual(expected)
      expect(resolve("self", "decline", given)).toBe("session_already_started")
    }
  )

  it("does not apply to who is injured", () => {
    const player = { answer: "injured", registration: "injured" } as const

    expect(resolve("self", "decline", { player })).toBe("invalid_transition")
    expect(resolve("operator", "decline", { player })).toBe(
      "invalid_transition"
    )
  })
})

describe("changing from not going to going (RN-033)", () => {
  const player = { answer: "declined" } as const

  it.each([
    [-1000, became("confirmed")],
    [0, became("confirmed")],
    [1, "answer_deadline_passed"],
    [1000, "answer_deadline_passed"],
  ])(
    "%i ms from the deadline, the player gets %j, and the operator always can",
    (offset, expected) => {
      const now = new Date(DEADLINE.getTime() + offset)

      expect(resolve("self", "confirm", { player, now })).toEqual(expected)
      expect(resolve("operator", "confirm", { player, now })).toEqual(
        became("confirmed")
      )
    }
  )

  it("ends before the deadline when the first match starts earlier", () => {
    const given = { player, session: IN_PROGRESS, now: EARLY }

    expect(resolve("self", "confirm", given)).toBe("session_already_started")
    expect(resolve("operator", "confirm", given)).toEqual(became("queued"))
  })

  it.each(["self", "operator"] as const)(
    "takes %s to the queue once the teams are drawn",
    (actor) => {
      expect(resolve(actor, "confirm", { player, session: DRAWN })).toEqual(
        became("queued")
      )
    }
  )

  it("has the deadline at 15 minutes before the start", () => {
    expect(answerDeadlineOf(STARTS_AT)).toEqual(DEADLINE)
  })
})

describe("getting injured (RN-034)", () => {
  it.each([null, "confirmed", "queued"] as const)(
    "is told by the player and by the operator, from %s",
    (answer) => {
      for (const actor of ["self", "operator"] as const) {
        for (const session of [PREPARING, DRAWN]) {
          expect(
            resolve(actor, "injure", { player: { answer }, session })
          ).toEqual(became("injured", "injured"))
        }
      }
    }
  )

  it("is not a way around the deadline: who is not going needs the operator", () => {
    const player = { answer: "declined" } as const

    expect(resolve("self", "injure", { player })).toBe("invalid_transition")
    expect(resolve("operator", "injure", { player })).toEqual(
      became("injured", "injured")
    )
  })

  it.each([
    [{ answer: "queued" }, became("injured", "injured")],
    [{ answer: "confirmed", teamId: "blue" }, "invalid_transition"],
    [{ answer: "confirmed", position: "goalkeeper" }, "invalid_transition"],
    [{ answer: "declined" }, "invalid_transition"],
    [{ answer: null }, "invalid_transition"],
  ] as const)(
    "in progress, is only of the operator and of who is queued: %j",
    (player, expected) => {
      const given = { player, session: IN_PROGRESS }

      expect(resolve("operator", "injure", given)).toEqual(expected)
      expect(resolve("self", "injure", given)).toBe("session_already_started")
    }
  )
})

describe("recovering (RN-034)", () => {
  const player = { answer: "injured", registration: "injured" } as const

  it.each([
    ["self", PREPARING, became("confirmed")],
    ["self", DRAWN, became("queued")],
    ["self", IN_PROGRESS, "session_already_started"],
    ["operator", PREPARING, became("confirmed")],
    ["operator", DRAWN, became("queued")],
    ["operator", IN_PROGRESS, became("queued")],
  ] as const)("%s, in %o", (actor, session, expected) => {
    expect(resolve(actor, "recover", { player, session, now: LATE })).toEqual(
      expected
    )
  })

  it("works for who was already injured before the session", () => {
    const given = { player: { registration: "injured" } } as const

    expect(resolve("self", "recover", given)).toEqual(became("confirmed"))
    expect(resolve("self", "recover", { ...given, session: DRAWN })).toEqual(
      became("queued")
    )
  })

  it("never takes who is not going back to the game", () => {
    const given = {
      player: { answer: "declined", registration: "injured" },
    } as const

    for (const actor of ["self", "operator"] as const) {
      expect(resolve(actor, "recover", given)).toEqual(became("declined"))
    }
    expect(resolve("self", "confirm", given)).toBe("invalid_transition")
  })

  it("is what the operator does by confirming or queueing an injured player", () => {
    expect(resolve("operator", "confirm", { player })).toEqual(
      became("confirmed")
    )
    expect(resolve("operator", "queue", { player })).toEqual(became("queued"))
  })

  it("is asked for by its name: going does not release an injury", () => {
    expect(resolve("self", "confirm", { player })).toBe("invalid_transition")
  })
})

describe("the queue (RN-035)", () => {
  it.each(["confirmed", "declined", "injured", null] as const)(
    "takes who the operator sends to it, from %s",
    (answer) => {
      expect(
        resolve("operator", "queue", { player: { answer }, session: DRAWN })
      ).toEqual(became("queued"))
    }
  )

  it("is not a place to choose alone", () => {
    expect(resolve("self", "queue")).toBe("invalid_transition")
  })

  it("does not take who is in a team of a game in progress", () => {
    expect(
      resolve("operator", "queue", {
        player: { answer: "confirmed", teamId: "blue" },
        session: IN_PROGRESS,
      })
    ).toBe("invalid_transition")
  })

  it("keeps who confirms again, and only the operator takes them back before the draw", () => {
    const player = { answer: "queued" } as const

    expect(resolve("self", "confirm", { player })).toEqual(became("queued"))
    expect(resolve("operator", "confirm", { player })).toEqual(
      became("confirmed")
    )
    expect(resolve("operator", "confirm", { player, session: DRAWN })).toEqual(
      became("queued")
    )
  })
})

describe("goalkeepers (RN-036)", () => {
  const goalkeeper = { position: "goalkeeper" } as const

  it.each(["fixed", "per_team"] as const)(
    "never go to the queue with %s, even late",
    (goalkeeperMode) => {
      for (const status of ["preparing", "drawn", "in_progress"] as const) {
        const session = { ...PREPARING, status, goalkeeperMode }
        const given = { player: goalkeeper, session, otherGoalkeepers: 1 }

        expect(resolve("operator", "confirm", given)).toEqual(
          became("confirmed")
        )
        expect(resolve("operator", "queue", given)).toBe("invalid_transition")
      }
    }
  )

  it("are outfield players without a strategy, and have no limit", () => {
    const session = {
      ...DRAWN,
      goalkeeperMode: "none",
      goalkeeperLimit: null,
    } as const
    const given = { player: goalkeeper, session, otherGoalkeepers: 9 }

    expect(resolve("self", "confirm", given)).toEqual(became("queued"))
    expect(
      resolve("self", "confirm", {
        ...given,
        session: { ...session, status: "preparing" },
      })
    ).toEqual(became("confirmed"))
  })

  it.each([
    ["self", "confirm", { answer: null }],
    ["operator", "confirm", { answer: "declined" }],
    ["self", "recover", { answer: "injured", registration: "injured" }],
    ["operator", "confirm", { answer: "injured", registration: "injured" }],
  ] as const)(
    "are refused over the limit: %s, %s",
    (actor, request, answer) => {
      const player = { ...goalkeeper, ...answer }

      expect(resolve(actor, request, { player, otherGoalkeepers: 2 })).toBe(
        "goalkeeper_limit_reached"
      )
      expect(resolve(actor, request, { player, otherGoalkeepers: 1 })).toEqual(
        became("confirmed")
      )
    }
  )

  it("stay when they confirm again with the goal full", () => {
    expect(
      resolve("self", "confirm", {
        player: { ...goalkeeper, answer: "confirmed" },
        otherGoalkeepers: 2,
      })
    ).toEqual(became("confirmed"))
  })
})

describe("sessions and players that take no answer", () => {
  const REQUESTS = ["confirm", "decline", "injure", "recover"] as const

  it.each([
    ["closed", "session_already_started"],
    ["voided", "session_already_started"],
    ["canceled", "invalid_transition"],
  ] as const)("refuses everything in a %s session", (status, selfCode) => {
    const session = { ...PREPARING, status }

    for (const request of REQUESTS) {
      expect(resolve("self", request, { session })).toBe(selfCode)
      expect(resolve("operator", request, { session })).toBe(
        "invalid_transition"
      )
    }
  })

  it("refuses to bring in an inactive player, but lets them out", () => {
    const player = { registration: "inactive" } as const

    for (const request of ["confirm", "injure", "recover"] as const) {
      expect(resolve("self", request, { player })).toBe("invalid_transition")
      expect(resolve("operator", request, { player })).toBe(
        "invalid_transition"
      )
    }
    expect(
      resolve("operator", "decline", {
        player: { ...player, answer: "queued" },
        session: IN_PROGRESS,
      })
    ).toEqual(became("declined", "inactive"))
    expect(resolve("operator", "decline", { player })).toBe(
      "invalid_transition"
    )
  })
})

describe("repeating the same request", () => {
  it.each([
    ["confirm", { answer: "confirmed", teamId: "blue" }],
    ["decline", { answer: "declined" }],
    ["injure", { answer: "injured", registration: "injured" }],
    ["injure", { answer: null, registration: "injured" }],
    ["recover", { answer: "confirmed" }],
  ] as const)("%s changes nothing for %j", (request, given) => {
    const player: AttendancePlayer = { ...PLAYER, ...given }
    const { answer, registration } = player

    expect(resolve("self", request, { player, session: DRAWN })).toEqual({
      answer,
      registration,
    })
  })
})

describe("shownStatusOf", () => {
  it.each([
    [null, "active", null],
    [null, "injured", "injured"],
    ["declined", "injured", "declined"],
    ["queued", "active", "queued"],
  ] as const)(
    "shows the answer %s of who is %s as %s",
    (answer, registration, shown) => {
      expect(shownStatusOf({ answer, registration })).toBe(shown)
    }
  )
})

describe("who is on the field without a team", () => {
  it.each([
    ["decline", "queued"],
    ["decline", "confirmed"],
    ["injure", "queued"],
  ] as const)(
    "stays there when the operator asks to %s (%s)",
    (request, answer) => {
      const situation = { player: { answer }, session: IN_PROGRESS }
      const refused = "invalid_transition"
      const onField = { ...situation, isOnField: true }
      expect(resolve("operator", request, onField)).toBe(refused)
      expect(resolve("operator", request, situation)).not.toBe(refused)
    }
  )
})

describe("isOffered", () => {
  const ask = (
    request: AttendanceRequest,
    { player, session = PREPARING, now = EARLY, isOnField = false }: Case = {},
    actor: AttendanceActor = "self"
  ) =>
    isOffered({
      actor,
      request,
      now,
      session,
      player: { ...PLAYER, ...player },
      otherGoalkeepers: 2,
      isOnField,
    })

  it("is false for what is refused and for what is already so", () => {
    expect(ask("confirm")).toBe(true)
    expect(ask("confirm", { session: IN_PROGRESS })).toBe(false)
    expect(ask("confirm", { player: { answer: "confirmed" } })).toBe(false)
    expect(ask("recover")).toBe(false)
    const queued = {
      player: { answer: "queued" },
      session: IN_PROGRESS,
    } as const
    expect(ask("decline", queued, "operator")).toBe(true)
    const onField = { ...queued, isOnField: true }
    expect(ask("decline", onField, "operator")).toBe(false)
    expect(ask("confirm", { player: { answer: "declined" }, now: LATE })).toBe(
      false
    )
    expect(
      ask("recover", {
        player: { answer: "declined", registration: "injured" },
      })
    ).toBe(true)
  })

  it.each(["self", "operator"] as const)(
    "to %s who shows as injured, is only the recovery",
    (actor) => {
      for (const answer of [null, "injured"] as const) {
        const player = { answer, registration: "injured" } as const

        expect(ask("recover", { player }, actor)).toBe(true)
        for (const request of ["confirm", "decline", "injure"] as const) {
          expect(ask(request, { player }, actor)).toBe(false)
        }
      }
    }
  )

  it("does not hide the answer of a goalkeeper when the goal is full", () => {
    expect(ask("confirm", { player: { position: "goalkeeper" } })).toBe(true)
  })
})

describe("carryOver to the other sessions that did not start", () => {
  const carry = (
    registration: AttendancePlayer["registration"],
    player: Partial<AttendancePlayer>,
    session = PREPARING,
    otherGoalkeepers = 0
  ) =>
    carryOver(registration, {
      player: { ...PLAYER, ...player },
      session,
      otherGoalkeepers,
    })

  it.each([
    ["confirmed", "injured"],
    ["queued", "injured"],
    ["injured", "injured"],
    ["declined", "declined"],
    [null, null],
  ] as const)("an injury turns %s into %s", (answer, expected) => {
    expect(carry("injured", { answer })).toBe(expected)
  })

  it.each([
    ["injured", PREPARING, "confirmed"],
    ["injured", DRAWN, "queued"],
    ["declined", PREPARING, "declined"],
    ["declined", DRAWN, "declined"],
    ["confirmed", DRAWN, "confirmed"],
    ["queued", PREPARING, "queued"],
    [null, PREPARING, null],
  ] as const)(
    "a recovery turns %s in %o into %s",
    (answer, session, expected) => {
      expect(carry("active", { answer }, session)).toBe(expected)
    }
  )

  it("leaves a goalkeeper without an answer when the goal is full", () => {
    const goalkeeper = { answer: "injured", position: "goalkeeper" } as const

    expect(carry("active", goalkeeper, DRAWN, 1)).toBe("confirmed")
    expect(carry("active", goalkeeper, DRAWN, 2)).toBeNull()
  })

  it.each(["confirmed", "queued", "injured", "declined", null] as const)(
    "the end of a player erases %s",
    (answer) => {
      expect(carry("inactive", { answer })).toBeNull()
    }
  )
})

describe("leavesTeam", () => {
  it.each([
    ["confirmed", false],
    ["queued", true],
    ["declined", true],
    ["injured", true],
    [null, true],
  ] as const)("a player of a team who becomes %s: %s", (next, leaves) => {
    expect(leavesTeam({ teamId: "blue" }, next)).toBe(leaves)
    expect(leavesTeam({ teamId: null }, next)).toBe(false)
  })
})

describe("answerInGoal (RN-036)", () => {
  const keeper = (answer: AttendancePlayer["answer"]): AttendancePlayer => ({
    ...PLAYER,
    answer,
    position: "goalkeeper",
  })
  const ONE = [keeper("confirmed")]
  const TWO = [...ONE, keeper("confirmed")]

  const check =
    (
      player: Partial<AttendancePlayer>,
      others: readonly AttendancePlayer[],
      session: Partial<AttendanceSession> = {}
    ) =>
    () =>
      answerInGoal({
        player: { ...PLAYER, ...player },
        others,
        session: { ...PREPARING, ...session },
      })

  it.each(["confirmed", "queued"] as const)(
    "refuses who is %s only past the limit of the game, and tells which one",
    (answer) => {
      expect(check({ answer }, ONE)).not.toThrow()
      expect(check({ answer }, TWO)).toThrow(
        expect.objectContaining({
          code: "goalkeeper_limit_in_game",
          details: { limit: 2, startsAt: STARTS_AT.toISOString() },
        })
      )
      expect(check({ answer }, TWO, { goalkeeperLimit: 3 })).not.toThrow()
    }
  )

  it("counts the goalkeepers in the queue, and nobody else", () => {
    const answer = "queued"
    const others = [
      keeper("injured"),
      keeper("declined"),
      keeper(null),
      { ...PLAYER, answer: "confirmed" },
      { ...PLAYER, answer },
    ] as const

    expect(check({ answer }, [...ONE, ...others])).not.toThrow()
    expect(check({ answer }, [...ONE, ...others, keeper(answer)])).toThrow(
      expect.objectContaining({ code: "goalkeeper_limit_in_game" })
    )
  })

  it.each([PREPARING, DRAWN, IN_PROGRESS])(
    "takes who is in the queue to the goal in a $status game",
    (session) => {
      expect(check({ answer: "queued" }, ONE, session)()).toBe("confirmed")
    }
  )

  it("takes an injured player from the queue too", () => {
    const injured = { answer: "queued", registration: "injured" } as const

    expect(check(injured, ONE, IN_PROGRESS)()).toBe("confirmed")
  })

  it.each([
    ["an inactive player", { registration: "inactive" }, DRAWN],
    ["who already is a goalkeeper", { position: "goalkeeper" }, DRAWN],
    [
      "who plays without a goalkeeper strategy",
      {},
      { ...PREPARING, goalkeeperMode: "none", goalkeeperLimit: null },
    ],
  ] as const)("keeps %s in the queue", (_who, player, session) => {
    expect(check({ answer: "queued", ...player }, ONE, session)()).toBe(
      "queued"
    )
  })

  it("has no limit without a goalkeeper strategy", () => {
    const none = { goalkeeperMode: "none", goalkeeperLimit: null } as const

    expect(check({ answer: "confirmed" }, TWO, none)).not.toThrow()
    expect(check({ answer: "queued" }, TWO, none)).not.toThrow()
  })

  it.each(["injured", "declined", null] as const)(
    "lets who is %s change, with the same answer",
    (answer) => {
      expect(check({ answer }, TWO)()).toBe(answer)
    }
  )

  it("lets who already is a goalkeeper stay, even over the limit", () => {
    const three = [...TWO, keeper("queued")]

    expect(check(keeper("confirmed"), three)).not.toThrow()
    expect(check(keeper("queued"), three)).not.toThrow()
  })
})
