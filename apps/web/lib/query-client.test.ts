import { expect, test } from "vitest"
import { ApiError } from "./api-client"
import { getQueryClient } from "./query-client"

test("reads the access again when any query finds out the session is over", async () => {
  const queryClient = getQueryClient()
  queryClient.setQueryData(["access"], { status: "signed_in" })
  const fail = (status: number) =>
    queryClient
      .fetchQuery({ queryKey: ["groups", String(status)], queryFn: () => Promise.reject(new ApiError(status)), retry: false })
      .catch(() => null)

  await fail(403)
  expect(queryClient.getQueryState(["access"])?.isInvalidated).toBe(false)

  await fail(401)
  expect(queryClient.getQueryState(["access"])?.isInvalidated).toBe(true)
})
