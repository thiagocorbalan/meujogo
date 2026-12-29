import { afterEach, describe, expect, test, vi } from "vitest"
import { countEntriesBehind, rewind } from "./flow-history"

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubEntries(paths: string[], index: number, otherDocuments: number[] = []) {
  const entries = paths.map((path, position) => ({
    index: position,
    url: `http://localhost${path}`,
    sameDocument: !otherDocuments.includes(position),
  }))
  vi.stubGlobal("navigation", { currentEntry: entries[index], entries: () => entries })
}

describe("countEntriesBehind", () => {
  test("counts only the entries of the screen that touch the current one", () => {
    stubEntries(["/new-group", "/g/racha", "/new-group", "/new-group?step=2", "/new-group?step=3", "/new-group?step=4"], 4)

    expect(countEntriesBehind("/new-group", 0)).toBe(2)
  })

  test("stops at an entry of another document, which would be loaded again", () => {
    stubEntries(["/new-group", "/new-group?step=2", "/new-group?step=1", "/new-group?step=2"], 3, [0, 1])

    expect(countEntriesBehind("/new-group", 0)).toBe(1)
    expect(countEntriesBehind("/new-group", 0, { acrossDocuments: true })).toBe(3)
  })

  test("is zero when the screen was opened by its address", () => {
    stubEntries(["/new-group?step=1"], 0)

    expect(countEntriesBehind("/new-group", 3)).toBe(0)
  })

  test("trusts the fallback in a browser that does not tell", () => {
    expect(countEntriesBehind("/new-group", 3)).toBe(3)
  })
})

describe("rewind", () => {
  test("runs the next move only after going back", async () => {
    window.history.replaceState(null, "", "/first")
    window.history.pushState(null, "", "/second")
    window.history.pushState(null, "", "/third")
    const next = vi.fn(() => window.location.pathname)

    rewind(2, next)
    expect(next).not.toHaveBeenCalled()

    await vi.waitFor(() => expect(next).toHaveReturnedWith("/first"))
    expect(next).toHaveBeenCalledTimes(1)
  })

  test("runs it at once when there is nothing to go back over", () => {
    const next = vi.fn()
    rewind(0, next)
    expect(next).toHaveBeenCalledTimes(1)
  })
})
