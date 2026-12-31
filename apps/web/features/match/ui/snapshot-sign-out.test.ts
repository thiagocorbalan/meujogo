import { IDBFactory } from "fake-indexeddb"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { groupsAs } from "../../group-shell/testing"
import { forgetEverySnapshot, readSnapshot, setActiveAccount, writeSnapshot } from "../adapters/device-snapshots"
import { matchWith, PLACE, SESSION } from "./testing"

const write = () =>
  writeSnapshot({
    accountId: "u1",
    matchId: PLACE.matchId,
    group: groupsAs("admin")[0]!,
    match: { ...matchWith([]), receivedAtMs: 0, receivedAtWallMs: Date.now() },
    session: SESSION,
    attendance: null,
  })
const forget = () => forgetEverySnapshot()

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

  expect(await readSnapshot(PLACE, { ms: 0, wallMs: Date.now() })).toBeNull()
})
