import type { Session } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { OTHER_SESSION } from "../access/test-support"
import { SESSION } from "../group-shell/testing"
import {
  ATTENDANCE,
  attendanceMissing,
  base,
  busy,
  changed,
  CHANGED,
  drawnWith,
  first,
  GET,
  hear,
  leaveDraw,
  missing,
  namesOf,
  openDraw,
  other,
  pass,
  signInToDraw,
} from "./draw-test-support"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

beforeEach(signInToDraw)
afterEach(leaveDraw)

describe("a request that the screen makes by itself, when the login changes right before it", () => {
  const NOBODY = { data: null, error: null }

  /** What is on the screen and was asked of the API when, after the game is read again, the login is another. */
  async function hearWithLogin(screen: Awaited<ReturnType<typeof openDraw>>, login: unknown, game: Partial<Session> = {}) {
    screen.handlers[GET] = () => {
      vi.mocked(authClient.getSession).mockResolvedValue(login as never)
      return Response.json({ ...base, ...game })
    }
    const before = screen.writes().length
    await hear()
    for (let time = 0; time < 10; time++) await pass(10_000)
    return screen.writes().length - before
  }

  test.each([
    ["another account", OTHER_SESSION],
    ["nobody", NOBODY],
  ])("with %s, the teams are not sent, and nothing is said of what nobody asked for", async (_, login) => {
    const screen = await openDraw()

    expect(await hearWithLogin(screen, login)).toBe(0)
    expect(toast.getToasts()).toEqual([])
    expect(screen.result.current.failure).toBeNull()
    expect(screen.namesOnScreen()).toEqual(namesOf(first))
    expect(screen.result.current.isUnsaved).toBe(true)
  })

  test("with another account, the teams that somebody else saved are not asked about", async () => {
    const screen = await openDraw(drawnWith(first))

    expect(await hearWithLogin(screen, OTHER_SESSION, drawnWith(other))).toBe(0)
    expect(toast.getToasts()).toEqual([])
  })

  test("with another account, a lack of people that was solved draws nothing", async () => {
    const screen = await openDraw({}, missing(3))
    screen.handlers[ATTENDANCE] = attendanceMissing(0)

    expect(await hearWithLogin(screen, OTHER_SESSION)).toBe(0)
    expect(toast.getToasts()).toEqual([])
  })

  test("a check made again looks at the login first", async () => {
    const screen = await openDraw()
    screen.answerPreview(busy)
    await hear()
    vi.mocked(authClient.getSession).mockResolvedValue(OTHER_SESSION as never)
    const before = screen.writes().length
    await pass(100_000)

    expect(screen.writes()).toHaveLength(before)
    expect(toast.getToasts()).toEqual([])
  })

  test("a login that cannot be read is tried again, and the teams go only once it is known", async () => {
    const screen = await openDraw()
    screen.answerPreview(changed)
    screen.handlers[GET] = () => {
      vi.mocked(authClient.getSession).mockRejectedValue(new TypeError("Failed to fetch"))
      return Response.json(base)
    }
    await hear()
    expect(screen.writes()).toHaveLength(1)
    expect(screen.result.current.failure).toBeNull()

    vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null } as never)
    await pass(2_000)
    await pass(0)
    expect(screen.result.current.failure?.message).toBe(CHANGED)
  })
})
