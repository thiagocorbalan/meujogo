import type { QueryClient } from "@tanstack/react-query"
import { expect, test, vi } from "vitest"
import { createQueryClient } from "./query-client"
import { readAgain } from "./read-again"

const queryKey = ["squad"]

/** Each read is answered by hand. */
function openReads() {
  const answers: ((value: string) => void)[] = []
  const queryFn = vi.fn(() => new Promise<string>((resolve) => answers.push(resolve)))
  const options = { queryKey, queryFn, staleTime: 0 }
  return { options, queryFn, answer: async (index: number, value: string) => {
    await vi.waitFor(() => expect(answers.length).toBeGreaterThan(index))
    answers[index]?.(value)
  } }
}

test.each([
  ["for the first time", () => {}],
  ["with something read before", (client: QueryClient) => client.setQueryData(queryKey, "old")],
  [
    "with what was already known to be old",
    async (client: QueryClient) => {
      client.setQueryData(queryKey, "old")
      await client.invalidateQueries({ queryKey })
    },
  ],
])("%s, what changes during the read is read too", async (_, before) => {
  const client = createQueryClient()
  await before(client)
  const { options, queryFn, answer } = openReads()
  const reading = readAgain(client, options)
  await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1))
  await client.invalidateQueries({ queryKey })
  await answer(0, "from before the change")
  await answer(1, "changed")

  expect(await reading).toBe("changed")
  expect(queryFn).toHaveBeenCalledTimes(2)
})

test("a read that was already going on is not taken for a new one", async () => {
  const client = createQueryClient()
  const { options, answer } = openReads()
  const going = client.fetchQuery(options).catch(() => "canceled")
  const reading = readAgain(client, options)
  await answer(0, "from before")
  await answer(1, "now")

  expect(await reading).toBe("now")
  expect(await going).toBe("canceled")
})

test("what could not be read again goes on as old", async () => {
  const client = createQueryClient()
  client.setQueryData(queryKey, "old")
  await client.invalidateQueries({ queryKey })
  const reading = readAgain(client, { queryKey, queryFn: () => Promise.reject(new Error("refused")) })

  await expect(reading).rejects.toThrow("refused")
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true)
})
