import { describe, expect, it, vi } from "vitest"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ListenToSession } from "./listen-to-session.js"
import { LiveHub } from "./live-hub.js"

const REQUEST = {
  groupId: "group_1",
  sessionId: "tonight",
  userId: "ana",
  slug: "racha",
  headers: new Headers({ cookie: "session=abc" }),
}

function setUp({ exists = true, userId = "ana", groupId = "group_1" } = {}) {
  const hub = new LiveHub(
    () => {},
    () => {}
  )
  const authenticate = vi.fn(async () => ({ id: userId }) as AuthenticatedUser)
  const authorize = vi.fn(async () => ({ groupId }) as GroupAccess)
  const useCase = new ListenToSession(
    { has: async () => exists },
    hub,
    { execute: authenticate },
    { execute: authorize }
  )
  return { hub, authenticate, authorize, useCase }
}

/** Whether the channel lives through a confirmation. */
async function survives(options: Parameters<typeof setUp>[0]) {
  vi.useFakeTimers()
  try {
    const { hub, useCase, ...asked } = setUp(options)
    const open = await useCase.execute(REQUEST)
    open({ receive: () => {}, end: () => {} })
    await vi.advanceTimersByTimeAsync(30_000)
    const isOpen = hub.connectionCount === 1
    hub.closeAll()
    return { isOpen, ...asked }
  } finally {
    vi.useRealTimers()
  }
}

describe("ListenToSession", () => {
  it("finds no session of another group", async () => {
    await expect(
      setUp({ exists: false }).useCase.execute(REQUEST)
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it("takes no place until the channel is opened", async () => {
    const { hub, useCase } = setUp()

    await useCase.execute(REQUEST)

    expect(hub.connectionCount).toBe(0)
  })

  it("reads again the login that opened it, and the role in the group", async () => {
    const { isOpen, authenticate, authorize } = await survives({})

    expect(isOpen).toBe(true)
    expect(authenticate).toHaveBeenCalledExactlyOnceWith(REQUEST.headers)
    expect(authorize).toHaveBeenCalledExactlyOnceWith({
      slug: "racha",
      userId: "ana",
      minimumRole: "player",
    })
  })

  it.each([
    ["the login is of another account", { userId: "rui" }],
    ["the address is of another group", { groupId: "group_2" }],
  ])("ends when %s", async (_why, options) => {
    expect((await survives(options)).isOpen).toBe(false)
  })
})
