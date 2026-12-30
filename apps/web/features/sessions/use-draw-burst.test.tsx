import type { DrawPreviewRequest } from "@meujogo/shared"
import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { OTHER_SESSION } from "../access/test-support"
import { FakeEventSource } from "../live/test-support"
import {
  ana,
  ATTENDANCE,
  attendanceMissing,
  busy,
  changed,
  CHANGED,
  drawnWith,
  first,
  GAP_MS,
  hear,
  leaveDraw,
  missing,
  namesOf,
  openDraw,
  other,
  pass,
  passGap,
  PREVIEW,
  SAVE,
  signInToDraw,
} from "./draw-test-support"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

beforeEach(signInToDraw)
afterEach(leaveDraw)

const MOST_PER_MINUTE = 10

/** A change each second, with the time to read each one. */
async function hearFor(seconds: number, onChange: (second: number) => void = () => {}) {
  for (let second = 0; second < seconds; second++) {
    onChange(second)
    act(() => FakeEventSource.last.update({ changes: ["attendance"] }))
    await pass(1_000)
  }
}

describe("changes one after the other, with teams on the screen", () => {
  test("are checked a few times a minute, and the last one always is", async () => {
    const { result, answerPreview, writes } = await openDraw()
    const before = writes().length
    await hearFor(60)
    const during = writes().length - before
    expect(during).toBeGreaterThan(1)
    expect(during).toBeLessThanOrEqual(MOST_PER_MINUTE)

    answerPreview(changed)
    await hearFor(1)
    await passGap()
    expect(result.current.failure?.message).toBe(CHANGED)
  })

  test("are checked at once when the first comes alone, and together when the others follow", async () => {
    const { writes } = await openDraw()
    await hear()
    expect(writes()).toHaveLength(2)

    await hear()
    await hear()
    await pass(GAP_MS - 600 - 1)
    expect(writes()).toHaveLength(2)
    await pass(1)
    await pass(0)
    expect(writes()).toHaveLength(3)
    await pass(30_000)
    expect(writes()).toHaveLength(3)

    await hear()
    expect(writes()).toHaveLength(4)
  })

  test("do not hold what the person asks for, which does not hold the check either", async () => {
    const { result, handlers, answerPreview, writes } = await openDraw()
    await hearFor(2)
    const routes = () => writes().map(({ route, body }) => [route, (body as Partial<DrawPreviewRequest>).keepTeams])
    expect(routes()).toHaveLength(2)

    act(() => result.current.move(ana, "queue", vi.fn()))
    await pass(0)
    expect(routes().slice(2)).toEqual([[PREVIEW, true]])
    answerPreview(() => Response.json(other))
    act(() => result.current.draw("random"))
    await pass(0)
    expect(routes().slice(3)).toEqual([[PREVIEW, false]])

    // The check of the second change, which waits since the first one, made at the end of the first second.
    await pass(GAP_MS - 1_000 - 1)
    expect(routes()).toHaveLength(4)
    await pass(1)
    await pass(0)
    expect(routes().slice(4)).toEqual([[PREVIEW, true]])

    await hearFor(1)
    handlers[SAVE] = busy
    act(() => result.current.save())
    await pass(0)
    expect(routes().slice(5)).toEqual([[SAVE, undefined]])
  })

  test("a check that the person interrupts is made again within the same limit", async () => {
    const { result, answerPreview, writes } = await openDraw()
    const before = writes().length
    let moves = 0
    // The answers take long enough for each check to be on its way when somebody is moved.
    answerPreview(() => new Promise((resolve) => setTimeout(() => resolve(Response.json(first)), 400)))
    for (let second = 0; second < 60; second++) {
      await hearFor(1)
      act(() => {
        if (result.current.isAsking || second % 3 !== 0) return
        moves += 1
        result.current.move(ana, "queue", vi.fn())
      })
    }
    expect(moves).toBeGreaterThan(10)
    expect(writes().length - before - moves).toBeLessThanOrEqual(MOST_PER_MINUTE)
  })

  test("that fail for now are tried again within the same limit", async () => {
    const { answerPreview, writes } = await openDraw()
    const before = writes().length
    answerPreview(busy)
    await hearFor(60)

    expect(writes().length - before).toBeLessThanOrEqual(MOST_PER_MINUTE)
  })

  test("bring the teams that somebody else keeps saving, and end with the last ones", async () => {
    const { serve, answerPreview, namesOnScreen, writes } = await openDraw(drawnWith(first))
    const before = writes().length
    await hearFor(61, (second) => {
      const saved = second % 2 === 0 ? other : first
      serve(drawnWith(saved))
      answerPreview(() => Response.json(saved))
    })
    await passGap()

    expect(writes().length - before).toBeLessThanOrEqual(MOST_PER_MINUTE + 2)
    expect(namesOnScreen()).toEqual(namesOf(other))
  })
})

describe("the check that waits for its turn", () => {
  test("goes with the screen", async () => {
    const { writes, unmount } = await openDraw()
    await hearFor(2)
    const before = writes().length
    unmount()
    await pass(600_000)

    expect(writes()).toHaveLength(before)
  })

  test("sends nothing once another account signed in", async () => {
    const { writes } = await openDraw()
    await hearFor(2)
    const before = writes().length
    vi.mocked(authClient.getSession).mockResolvedValue(OTHER_SESSION as never)
    await pass(600_000)

    expect(writes()).toHaveLength(before)
  })
})

describe("changes one after the other, with too few people to draw", () => {
  test("draw again a few times a minute, and end with how many are missing now", async () => {
    const { result, handlers, answerPreview, writes } = await openDraw({}, missing(3))
    const before = writes().length
    const nowMissing = (count: number) => {
      handlers[ATTENDANCE] = attendanceMissing(count)
      answerPreview(missing(count))
    }
    await hearFor(60, (second) => nowMissing(second % 2 === 0 ? 2 : 3))
    const during = writes().length - before
    expect(during).toBeGreaterThan(1)
    expect(during).toBeLessThanOrEqual(MOST_PER_MINUTE)

    await hearFor(1, () => nowMissing(1))
    await passGap()
    expect(result.current.failure?.message).toBe("Faltam 1 jogadores.")
  })

  test("one that changes nothing does not hold the next", async () => {
    const { handlers, answerPreview, namesOnScreen } = await openDraw({}, missing(3))
    handlers[ATTENDANCE] = attendanceMissing(3)
    await hear()
    handlers[ATTENDANCE] = attendanceMissing(0)
    answerPreview(() => Response.json(first))
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(first))
  })
})
