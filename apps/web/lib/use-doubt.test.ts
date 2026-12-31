import { act, renderHook } from "@testing-library/react"
import { expect, test } from "vitest"
import { AccountChangedError } from "./account-errors"
import { ApiError, NetworkError } from "./api-client"
import { useDoubt } from "./use-doubt"

test.each<[string, Error | null, boolean]>([
  ["stays when the session is over", new ApiError(401, "unauthenticated"), true],
  ["stays when another account signed in", new AccountChangedError(null), true],
  ["stays when the person can no longer ask", new ApiError(403, "forbidden"), true],
  ["stays when there were too many requests", new ApiError(429, "too_many_requests"), true],
  ["stays when the API could not look at it", new ApiError(503, "session_busy"), true],
  ["goes away when the API refuses what was asked", new ApiError(409, "match_end_changed"), false],
  ["goes away when it works", null, false],
])("the doubt about a try without an answer %s", (_, outcome, isInDoubt) => {
  const { result } = renderHook(useDoubt)
  act(() => result.current.noteTry(new NetworkError()))
  act(() => result.current.noteTry(outcome))

  expect(result.current.isInDoubt).toBe(isInDoubt)
})
