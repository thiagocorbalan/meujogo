import { describe, expect, it } from "vitest"
import { FakePool, transactionsOver } from "../../../testing/fake-pool.js"
import { EvaluateFlags } from "../application/evaluate-flags.js"
import { DrizzleGroupFlagReader } from "./drizzle-group-flag-reader.js"
import { RequestCachedGroupFlags } from "./request-cached-group-flags.js"

function counting() {
  const reads: string[] = []
  const state = { isOn: false }
  const flags = new RequestCachedGroupFlags({
    listFor: async (groupId) => {
      reads.push(groupId)
      return [{ key: "novo", enabledByDefault: state.isOn, override: null }]
    },
  })
  return { flags, reads, state }
}

const inRequest = <Result>(
  flags: RequestCachedGroupFlags,
  work: () => Promise<Result>
) =>
  new Promise<Result>((resolve, reject) => {
    flags.runRequest(() => void work().then(resolve, reject))
  })

const isOn = async (flags: RequestCachedGroupFlags, groupId = "racha") =>
  (await flags.listFor(groupId))[0]?.enabledByDefault

describe("RequestCachedGroupFlags (UC-36)", () => {
  it("reads a group once in a request, also at the same time", async () => {
    const { flags, reads } = counting()

    await inRequest(flags, async () => {
      await Promise.all([isOn(flags), isOn(flags)])
      await isOn(flags)
      await isOn(flags, "pelada")
    })

    expect(reads).toEqual(["racha", "pelada"])
  })

  it("sees a change in the next request, not in the middle of one", async () => {
    const { flags, state } = counting()

    const during = await inRequest(flags, async () => {
      const before = await isOn(flags)
      state.isOn = true
      return [before, await isOn(flags)]
    })

    expect(during).toEqual([false, false])
    await expect(inRequest(flags, () => isOn(flags))).resolves.toBe(true)
  })

  it("keeps nothing outside a request", async () => {
    const { flags, reads } = counting()

    await isOn(flags)
    await isOn(flags)

    expect(reads).toEqual(["racha", "racha"])
  })

  it("asks the database once in a request, in sequence or at the same time", async () => {
    const pool = new FakePool()
    const { database } = transactionsOver(pool)
    const cached = new RequestCachedGroupFlags(
      new DrizzleGroupFlagReader(database)
    )
    const flags = new EvaluateFlags(cached)
    const askThreeTimes = async () => {
      await flags.isEnabled("novo" as never, "racha")
      await Promise.all([
        flags.isEnabled("outro" as never, "racha"),
        flags.listEnabled("racha"),
      ])
    }

    await inRequest(cached, askThreeTimes)
    expect(pool.log).toHaveLength(1)

    await inRequest(cached, askThreeTimes)
    expect(pool.log).toHaveLength(2)
  })
})
