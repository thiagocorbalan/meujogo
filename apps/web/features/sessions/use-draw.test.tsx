import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { apiFailure } from "../group-shell/testing"
import {
  ana,
  ATTENDANCE,
  attendanceMissing,
  base,
  bia,
  busy,
  caio,
  changed,
  CHANGED,
  drawnWith,
  duda,
  enzo,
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
import { later, previewOf } from "./test-support"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

beforeEach(signInToDraw)
afterEach(leaveDraw)

describe("teams that are not saved, when somebody else changes the game", () => {
  test("stay, and the notice of a refused save comes without trying to save", async () => {
    const { result, answerPreview, namesOnScreen, lastPreview, writes } = await openDraw()
    answerPreview(changed)
    await hear()

    expect(lastPreview()).toMatchObject({ keepTeams: true, attendanceVersion: "v1" })
    expect(result.current.failure?.message).toBe(CHANGED)
    expect(result.current.canSave).toBe(false)
    expect(result.current.isUnsaved).toBe(true)
    expect(namesOnScreen()).toEqual(namesOf(first))
    expect(writes().map(({ route }) => route)).toEqual([PREVIEW, PREVIEW])
  })
  test("take the new names and summary, without a notice", async () => {
    const { result, answerPreview, namesOnScreen } = await openDraw({}, () => Response.json({ ...first, repeated: true }))
    const renamed = { ...ana, name: "Ana Paula" }
    answerPreview(() =>
      Response.json(
        previewOf([[renamed, bia], [caio, duda]], { queue: [enzo], summaryOf: () => ({ averageElo: 1300, goalsPerMatch: 1 }) })
      )
    )
    await hear()

    expect(namesOnScreen()?.[0]).toEqual(["Ana Paula", "Bia"])
    expect(result.current.board?.teams[0]?.summary?.averageElo).toBe(1300)
    expect(result.current.board?.repeated).toBe(true)
    expect(result.current.failure).toBeNull()
    expect(result.current.canSave).toBe(true)
  })

  test("are not held by the check, nor by one that fails", async () => {
    const { result, answerPreview, namesOnScreen } = await openDraw()
    const { response, answer } = later()
    answerPreview(() => response)
    await hear()
    expect(result.current.isAsking).toBe(false)
    expect(result.current.canSave).toBe(true)

    answer(busy())
    await pass(0)
    expect(result.current.failure).toBeNull()
    expect(result.current.canSave).toBe(true)
    expect(namesOnScreen()).toEqual(namesOf(first))
  })

  test("the notice takes the place of a failure from before", async () => {
    const { result, answerPreview } = await openDraw()
    answerPreview(busy)
    act(() => result.current.move(ana, "queue", vi.fn()))
    await pass(0)
    expect(result.current.failure?.message).toBe("Tenta de novo.")
    answerPreview(changed)
    await hear()

    expect(result.current.failure?.message).toBe(CHANGED)
  })

  test("another draw solves it, and what changes later is told again", async () => {
    const { result, answerPreview, writes } = await openDraw()
    answerPreview(changed)
    await hear()
    await hear()
    expect(writes()).toHaveLength(2)

    answerPreview(() => Response.json(other))
    act(() => result.current.draw("balanced"))
    await pass(0)
    expect(result.current.failure).toBeNull()
    answerPreview(changed)
    await passGap()
    await hear()
    expect(result.current.failure?.message).toBe(CHANGED)
  })

  test("somebody moved stays where they were put", async () => {
    const { result, serve, answerPreview, namesOnScreen } = await openDraw(drawnWith(first))
    const moved = previewOf([[bia], [caio, duda]], { queue: [enzo, ana] })
    answerPreview(() => Response.json(moved))
    act(() => result.current.move(ana, "queue", vi.fn()))
    await pass(0)
    serve(drawnWith(other))
    answerPreview(changed)
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(moved))
    expect(result.current.failure?.message).toBe(CHANGED)
  })
})

describe("teams with nothing to save, when somebody else changes the game", () => {
  test("give place to the ones that were saved", async () => {
    const { result, serve, answerPreview, namesOnScreen, lastPreview } = await openDraw(drawnWith(first))
    expect(result.current.replacedCount).toBe(0)
    serve(drawnWith(other))
    answerPreview(() => Response.json(other))
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(other))
    expect(lastPreview()).toMatchObject({ keepTeams: true })
    expect(lastPreview().attendanceVersion).toBeUndefined()
    expect(result.current.replacedCount).toBe(1)
    expect(result.current.failure).toBeNull()
    expect(result.current.isUnsaved).toBe(false)
    expect(result.current.canSave).toBe(true)
  })

  test("the same teams saved again stay without going away, and can be changed from there", async () => {
    const { result, answerPreview, lastPreview } = await openDraw(drawnWith(first))
    const { response, answer } = later()
    answerPreview(() => response)
    await hear()
    expect(result.current.isAsking).toBe(false)
    expect(result.current.board?.teams[0]?.summary).not.toBeNull()
    expect(lastPreview().attendanceVersion).toBeUndefined()

    answer(Response.json({ ...first, attendanceVersion: "v2" }))
    await pass(0)
    expect(result.current.board?.attendanceVersion).toBe("v2")
    expect(result.current.replacedCount).toBe(0)
  })

  test("are told each time, also when it happens twice", async () => {
    const { result, serve, answerPreview } = await openDraw(drawnWith(first))
    serve(drawnWith(other))
    answerPreview(() => Response.json(other))
    await hear()
    expect(result.current.news).toBe("Times carregados.")

    const { response, answer } = later()
    serve(drawnWith(first))
    answerPreview(() => response)
    await passGap()
    await hear()
    expect(result.current.news).toBe("Carregando os times.")
    answer(Response.json(first))
    await pass(0)
    expect(result.current.news).toBe("Times carregados.")
  })

  test("the new ones also solve an old notice", async () => {
    const { result, serve, answerPreview, namesOnScreen } = await openDraw(drawnWith(first), changed)
    expect(result.current.failure?.message).toBe(CHANGED)
    serve(drawnWith(other))
    answerPreview(() => Response.json(other))
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(other))
    expect(result.current.failure).toBeNull()
    expect(result.current.canSave).toBe(true)
  })

  test("with the attendance open again, stay with the notice", async () => {
    const { result, serve, answerPreview, namesOnScreen } = await openDraw(drawnWith(first))
    serve({ status: "preparing" })
    answerPreview(changed)
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(first))
    expect(result.current.failure?.message).toBe(CHANGED)
    expect(result.current.canSave).toBe(false)
  })

  test("teams equal to the ones just saved elsewhere are not old", async () => {
    const { result, serve, answerPreview } = await openDraw()
    serve(drawnWith(first))
    answerPreview(() => Response.json({ ...first, attendanceVersion: "v2" }))
    await hear()

    expect(result.current.failure).toBeNull()
    expect(result.current.isUnsaved).toBe(false)
    expect(result.current.board?.attendanceVersion).toBe("v2")
  })
})

describe("a request on its way when somebody else changes the game", () => {
  test("a move ends first, and is then checked with its own version", async () => {
    const { result, answerPreview, lastPreview, writes, namesOnScreen } = await openDraw()
    const { response, answer } = later()
    answerPreview(() => response)
    act(() => result.current.move(ana, "queue", vi.fn()))
    await hear()
    expect(writes()).toHaveLength(2)

    const moved = previewOf([[bia], [caio, duda]], { queue: [enzo, ana], attendanceVersion: "v2" })
    answerPreview(changed)
    answer(Response.json(moved))
    await pass(0)
    expect(writes()).toHaveLength(3)
    expect(lastPreview()).toMatchObject({ queue: [enzo.id, ana.id], attendanceVersion: "v2" })
    expect(namesOnScreen()).toEqual(namesOf(moved))
    expect(result.current.failure?.message).toBe(CHANGED)
  })

  test("the answer to an old check does not touch the draw asked for meanwhile, which is checked after", async () => {
    const { result, answerPreview, writes, namesOnScreen } = await openDraw()
    const check = later()
    answerPreview(() => check.response)
    await hear()
    const drawing = later()
    answerPreview(() => drawing.response)
    act(() => result.current.draw("random"))
    await pass(0)
    check.answer(changed())
    await pass(0)
    expect(result.current.failure).toBeNull()

    answerPreview(() => Response.json(other))
    drawing.answer(Response.json(other))
    await pass(0)
    expect(writes()).toHaveLength(3)
    await passGap()
    expect(namesOnScreen()).toEqual(namesOf(other))
    expect(result.current.canSave).toBe(true)
    expect(writes()).toHaveLength(4)
  })

  test("who saves sees neither a notice nor another answer, and leaves", async () => {
    const { result, onSaved, handlers, serve, answerPreview, reads, writes, namesOnScreen } = await openDraw()
    const { response, answer } = later()
    handlers[SAVE] = () => response
    act(() => result.current.save())
    answerPreview(changed)
    await hear()
    expect(reads()).toEqual([])

    serve(drawnWith(first))
    answer(Response.json({ ...base, ...drawnWith(first) }))
    await pass(600)
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(result.current.failure).toBeNull()
    expect(namesOnScreen()).toEqual(namesOf(first))
    expect(writes().map(({ route }) => route)).toEqual([PREVIEW, SAVE])
  })

  test("a save that fails is checked after", async () => {
    const { result, handlers, answerPreview } = await openDraw()
    const check = later()
    answerPreview(() => check.response)
    await hear()
    handlers[SAVE] = busy
    answerPreview(changed)
    act(() => result.current.save())
    await passGap()

    expect(result.current.failure?.message).toBe(CHANGED)
  })
})

describe("a check that fails for now", () => {
  const limited = () => apiFailure(429, "rate_limited", "Muitas tentativas. Espera um pouco.")
  const offline = () => Promise.reject(new TypeError("Failed to fetch"))

  beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(1))
  afterEach(() => void vi.restoreAllMocks())

  test.each([
    ["without a connection", offline],
    ["over the limit", limited],
    ["with the API busy", busy],
  ])("%s, is made again by itself, and then tells what changed", async (_, fail) => {
    const { result, answerPreview, writes } = await openDraw()
    answerPreview(fail)
    await hear()
    expect(writes()).toHaveLength(2)
    expect(result.current.failure).toBeNull()

    answerPreview(changed)
    await pass(GAP_MS - 1)
    expect(writes()).toHaveLength(2)
    await pass(1)
    await pass(0)
    expect(result.current.failure?.message).toBe(CHANGED)
  })

  test("waits longer each time, and gives up until the next change", async () => {
    const { answerPreview, writes } = await openDraw()
    answerPreview(limited)
    await hear()
    const checksAfter = async (ms: number) => {
      await pass(ms)
      await pass(0)
      return writes().length - 2
    }
    expect(await checksAfter(GAP_MS)).toBe(1)
    expect(await checksAfter(GAP_MS)).toBe(2)
    expect(await checksAfter(7_999)).toBe(2)
    expect(await checksAfter(1)).toBe(3)
    expect(await checksAfter(15_999)).toBe(3)
    expect(await checksAfter(1)).toBe(4)
    // In steps, because each check waits for the screen to be drawn.
    for (let time = 0; time < 20; time++) await checksAfter(10_000)
    expect(await checksAfter(0)).toBe(5)

    await hear()
    expect(await checksAfter(GAP_MS)).toBe(7)
  })

  test("is not made again when it is refused for good", async () => {
    const { answerPreview, writes } = await openDraw()
    answerPreview(() => apiFailure(403, "forbidden", "Você não pode fazer isso."))
    await hear()
    await pass(600_000)

    expect(writes()).toHaveLength(2)
  })

  test("waits for what the person asked for", async () => {
    const { result, answerPreview, writes } = await openDraw()
    answerPreview(busy)
    await hear()
    const { response, answer } = later()
    answerPreview(() => response)
    act(() => result.current.draw("balanced"))
    await pass(10_000)
    expect(writes()).toHaveLength(3)

    answerPreview(() => Response.json(other))
    answer(Response.json(other))
    await pass(0)
    expect(writes()).toHaveLength(4)
  })

  test("stops with the screen", async () => {
    const { answerPreview, writes, unmount } = await openDraw()
    answerPreview(busy)
    await hear()
    unmount()
    await pass(600_000)

    expect(writes()).toHaveLength(2)
  })
})

describe("without teams on the screen", () => {
  test("shows the ones that somebody else saved", async () => {
    const { result, serve, answerPreview, namesOnScreen, lastPreview } = await openDraw({}, busy)
    serve(drawnWith(other))
    answerPreview(() => Response.json(other))
    await hear()

    expect(namesOnScreen()).toEqual(namesOf(other))
    expect(lastPreview().keepTeams).toBe(true)
    expect(result.current.isUnsaved).toBe(false)
  })

  test("for lack of people, draws again only once how many are missing changes", async () => {
    const { result, handlers, answerPreview, namesOnScreen, writes } = await openDraw({}, missing(3))
    handlers[ATTENDANCE] = attendanceMissing(3)
    await hear()
    await hear()
    expect(writes()).toHaveLength(1)

    handlers[ATTENDANCE] = attendanceMissing(2)
    answerPreview(missing(2))
    await hear()
    expect(result.current.failure?.message).toBe("Faltam 2 jogadores.")
    await hear()
    expect(writes()).toHaveLength(2)

    handlers[ATTENDANCE] = attendanceMissing(0)
    answerPreview(() => Response.json(first))
    await passGap()
    await hear()
    expect(namesOnScreen()).toEqual(namesOf(first))
  })

  test("for lack of people, draws again when somebody confirmed before the answer came", async () => {
    const drawing = later()
    const { handlers, answerPreview, namesOnScreen, writes } = await openDraw({}, () => drawing.response)
    const attendance = later()
    handlers[ATTENDANCE] = () => attendance.response
    await hear()
    answerPreview(() => Response.json(first))
    drawing.answer(missing(3)())
    await pass(0)
    expect(writes()).toHaveLength(1)

    attendance.answer(attendanceMissing(0)())
    await pass(0)
    await pass(0)
    expect(namesOnScreen()).toEqual(namesOf(first))
    expect(writes()).toHaveLength(2)
  })

  test("after another failure, the new try is up to the person", async () => {
    const { writes } = await openDraw({}, busy)
    await hear()

    expect(writes()).toHaveLength(1)
  })
})

describe("nothing to check", () => {
  test.each([
    ["a game that is over", { status: "canceled" as const }],
    ["a match that started", { ...drawnWith(first), status: "in_progress" as const }],
  ])("%s", async (_, game) => {
    const { serve, writes } = await openDraw()
    serve(game)
    await hear()

    expect(writes()).toHaveLength(1)
  })

  test("saved teams that could not be opened wait for the new try", async () => {
    const { result, writes } = await openDraw(drawnWith(first), busy)
    await hear()

    expect(writes()).toHaveLength(1)
    expect(result.current.hasFailedToOpen).toBe(true)
  })
})
