import { QueryClient } from "@tanstack/react-query"
import { expect, test } from "vitest"
import { refreshAfterWrite } from "../courts/court-queries"
import { settingsQuery } from "./settings-queries"

test("a write on the courts makes the settings old, because the default court is one of them", () => {
  const queryClient = new QueryClient()
  const { queryKey } = settingsQuery("racha")
  queryClient.setQueryData(queryKey, {} as never)

  refreshAfterWrite(queryClient, "racha", null)

  expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
})
