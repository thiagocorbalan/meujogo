import { QueryClient } from "@tanstack/react-query"
import { expect, test, vi } from "vitest"
import { forgetSignedOutAccount } from "../../access/sign-out"
import { keptCommands } from "./kept-commands"

const place = { slug: "racha", sessionId: "s1", matchId: "m1" }
const ACCOUNT_ID = "u1"

test("are the same each time that the match opens, and only for that match and account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, place, ACCOUNT_ID)

  expect(keptCommands(client, place, ACCOUNT_ID)).toBe(commands)
  expect(keptCommands(client, { ...place, matchId: "m2" }, ACCOUNT_ID)).not.toBe(commands)
  expect(keptCommands(client, place, "u2")).not.toBe(commands)
})

test("go away with the data of the account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, place, ACCOUNT_ID)
  const close = vi.spyOn(commands, "close")
  forgetSignedOutAccount(client)

  expect(close).toHaveBeenCalledOnce()
  expect(keptCommands(client, place, ACCOUNT_ID)).not.toBe(commands)
})
