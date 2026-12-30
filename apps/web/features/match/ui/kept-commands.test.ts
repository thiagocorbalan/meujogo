import { QueryClient } from "@tanstack/react-query"
import { expect, test } from "vitest"
import { forgetSignedOutAccount } from "../../access/sign-out"
import { keptCommands } from "./kept-commands"

const place = { slug: "racha", sessionId: "s1", matchId: "m1" }
const EMAIL = "rodrigo@email.com"

test("are the same each time that the match opens, and only for that match and account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, place, EMAIL)

  expect(keptCommands(client, place, EMAIL)).toBe(commands)
  expect(keptCommands(client, { ...place, matchId: "m2" }, EMAIL)).not.toBe(commands)
  expect(keptCommands(client, place, "marta@email.com")).not.toBe(commands)
})

test("go away with the data of the account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, place, EMAIL)
  forgetSignedOutAccount(client)

  expect(keptCommands(client, place, EMAIL)).not.toBe(commands)
})
