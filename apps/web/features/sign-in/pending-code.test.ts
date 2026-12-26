import { afterEach, expect, test } from "vitest"
import { clearPendingCode, readPendingCode, resendWaitSeconds, savePendingCode } from "./pending-code"

afterEach(() => sessionStorage.clear())

test("remembers the request until it is cleared", () => {
  savePendingCode({ email: "rodrigo@email.com", requestedAt: 1_000 })
  expect(readPendingCode()).toEqual({ email: "rodrigo@email.com", requestedAt: 1_000 })

  clearPendingCode()
  expect(readPendingCode()).toBeNull()
})

test.each(["not json", "null", '{"email":"rodrigo@email.com"}', '{"email":3,"requestedAt":1}'])(
  "ignores the broken value %s",
  (stored) => {
    savePendingCode({ email: "rodrigo@email.com", requestedAt: 1_000 })
    sessionStorage.setItem(sessionStorage.key(0)!, stored)

    expect(readPendingCode()).toBeNull()
  }
)

test.each([
  ["right after the request", 0, 60],
  ["during the wait", 18_000, 42],
  ["in the last instant", 59_001, 1],
  ["when the wait ends", 60_000, 0],
  ["long after", 600_000, 0],
  ["when the clock went back", -90_000, 60],
])("counts the wait %s", (_, elapsed, expected) => {
  const requestedAt = 1_000_000

  expect(resendWaitSeconds(requestedAt, requestedAt + elapsed)).toBe(expected)
})
