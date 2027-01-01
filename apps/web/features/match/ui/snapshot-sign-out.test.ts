import { IDBFactory } from "fake-indexeddb"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { groupsAs } from "../../group-shell/testing"
import { activeAccount, forgetSnapshotsOf, readSnapshot, setActiveAccount, writeSnapshot } from "../adapters/device-snapshots"
import { matchWith, PLACE, SESSION } from "./testing"

const write = (accountId = "u1") =>
  writeSnapshot({
    accountId,
    matchId: PLACE.matchId,
    group: groupsAs("admin")[0]!,
    match: { ...matchWith([]), receivedAtMs: 0, receivedAtWallMs: Date.now() },
    session: SESSION,
    attendance: null,
  })
const forget = () => forgetSnapshotsOf("u1")
const read = () => readSnapshot(PLACE, { ms: 0, wallMs: Date.now() })

beforeEach(async () => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  await setActiveAccount("u1")
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each([
  ["before", [write, forget]],
  ["after", [forget, write]],
])("a match being kept right %s the person signs out does not stay", async (_, both) => {
  await Promise.all(both.map((act) => act()))
  await setActiveAccount("u1")

  expect(await read()).toBeNull()
})

test("an account that leaves late takes only what is its own", async () => {
  await write()
  await setActiveAccount("u2")
  await write("u2")
  await forget()
  expect(await activeAccount()).toBe("u2")
  expect((await read())?.accountId).toBe("u2")
  await setActiveAccount("u1")

  expect(await read()).toBeNull()
})
