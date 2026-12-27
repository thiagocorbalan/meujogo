import { afterEach, expect, test, vi } from "vitest"
import { clearLastGroup, readLastGroup, saveLastGroup } from "./last-group"

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

test("remembers the last group until it is cleared", () => {
  expect(readLastGroup()).toBeNull()

  saveLastGroup("racha-do-bolinha")
  saveLastGroup("pelada-de-quinta")
  expect(readLastGroup()).toBe("pelada-de-quinta")

  clearLastGroup()
  expect(readLastGroup()).toBeNull()
})

test("goes on without a memory when the browser has no storage", () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("The operation is insecure.", "SecurityError")
  })

  expect(() => saveLastGroup("racha-do-bolinha")).not.toThrow()
  expect(readLastGroup()).toBeNull()
  expect(() => clearLastGroup()).not.toThrow()
})
