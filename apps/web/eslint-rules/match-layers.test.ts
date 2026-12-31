// @vitest-environment node
import path from "node:path"
import { ESLint } from "eslint"
import { beforeAll, describe, expect, test } from "vitest"

const WEB_ROOT = path.resolve(import.meta.dirname, "..")
const RULES = ["match-layers/dependency-direction", "match-layers/device-storage"]

/** With the configuration of the app, so that the rule being left out of it fails here too. */
const eslint = new ESLint({ cwd: WEB_ROOT })

async function violationsOf(code: string, file = "application/use-case.ts", rules = RULES.slice(0, 1)) {
  const [result] = await eslint.lintText(code, { filePath: path.join(WEB_ROOT, "features/match", file) })
  return result!.messages.filter(({ ruleId }) => ruleId !== null && rules.includes(ruleId)).map(({ message }) => message)
}

// The first run loads the configuration and its plugins, which would count in the time of the first case.
beforeAll(async () => {
  await violationsOf("")
})

describe("the use cases", () => {
  test.each([
    `import { useState } from "react"`,
    `import { useQuery } from "@tanstack/react-query"`,
    `import { useRouter } from "next/navigation"`,
    `import { Icon } from "@meujogo/ui/components/icon"`,
    `import { apiGet } from "../../../lib/api-client"`,
    `import { createHttpMatchGateway } from "../adapters/http-match-gateway"`,
    `import { MatchScreen } from "../ui/match-screen"`,
    `import { sessionPath } from "../../sessions/session-paths"`,
    `import { matchSchema } from "@meujogo/shared"`,
    `import { matchSchema, type Match } from "@meujogo/shared"`,
    `export { apiGet } from "../../../lib/api-client"`,
    `export * from "../ui/match-screen"`,
    `export const load = () => import("../../../lib/api-client")`,
    "export const load = (name: string) => import(`../ui/${name}`)",
    `export type Client = typeof import("../../../lib/api-client")`,
    `export type Key = import("@tanstack/react-query").QueryKey`,
  ])("cannot have %s", async (code) => {
    expect(await violationsOf(code)).toHaveLength(1)
  })

  test.each([
    "fetch('/')",
    "indexedDB.open('x')",
    "window.location",
    "document.title",
    "navigator.onLine",
    "globalThis.fetch",
    "self.caches",
    "new XMLHttpRequest()",
    "localStorage.length",
    "sessionStorage.length",
    "new EventSource('/')",
    "new WebSocket('/')",
    "new BroadcastChannel('x')",
    "caches.keys()",
  ])(
    "cannot use the global %s",
    async (code) => {
      expect(await violationsOf(`export const read = () => ${code}`)).toHaveLength(1)
    }
  )

  test.each([
    `import { scoreOf } from "@meujogo/engines"`,
    `import type { Match } from "@meujogo/shared"`,
    `import { type Match } from "@meujogo/shared"`,
    `import { playedAt } from "./match-time"`,
    `import { serverTimeAt } from "../../../lib/server-clock"`,
    `export type Match = import("@meujogo/shared").Match`,
    `export const read = (window: string) => window`,
  ])("can have %s", async (code) => {
    expect(await violationsOf(code)).toEqual([])
  })

  test("only a test has the test runner", async () => {
    const code = `import { test } from "vitest"`

    expect(await violationsOf(code)).toHaveLength(1)
    expect(await violationsOf(code, "application/use-case.test.ts")).toEqual([])
  })
})

describe("the adapters", () => {
  test.each([
    `import { GatewayUnavailable } from "../application/match-gateway"`,
    `import { apiGet } from "../../../lib/api-client"`,
    `import { matchSchema } from "@meujogo/shared"`,
    `import { z } from "zod"`,
    `export const ask = () => fetch("/")`,
  ])("can have %s", async (code) => {
    expect(await violationsOf(code, "adapters/gateway.ts")).toEqual([])
  })

  test.each([
    `import { useState } from "react"`,
    `import { MatchScreen } from "../ui/match-screen"`,
    `import { confirmAccount } from "../../access/access-query"`,
  ])("cannot have %s", async (code) => {
    expect(await violationsOf(code, "adapters/gateway.ts")).toHaveLength(1)
  })
})

describe("the database of the device", () => {
  const STORAGE = RULES.slice(1)

  test.each([
    ["application/use-case.ts", "indexedDB.open('x')"],
    ["adapters/http-match-gateway.ts", "indexedDB.open('x')"],
    ["adapters/device-command-queue.ts", "indexedDB.open('x')"],
    ["ui/kept-commands.ts", "window.indexedDB"],
    ["ui/kept-commands.ts", `globalThis["indexedDB"]`],
    ["../sessions/session-queries.ts", "indexedDB.open('x')"],
    ["../../lib/device-clock.ts", "self.indexedDB"],
  ])("is not for %s, with %s", async (file, code) => {
    expect(await violationsOf(`export const read = () => ${code}`, file, STORAGE)).toHaveLength(1)
  })

  test("is for its storage and for the tests", async () => {
    const code = "export const read = () => indexedDB.open('x')"

    expect(await violationsOf(code, "adapters/device-storage.ts", STORAGE)).toEqual([])
    expect(await violationsOf(code, "adapters/device-command-queue.test.ts", STORAGE)).toEqual([])
  })
})

test("the screens put everything together", async () => {
  const code = `import { useState } from "react"\nimport { apiGet } from "../../../lib/api-client"\nwindow.scrollTo(0, 0)`

  expect(await violationsOf(code, "ui/match-screen.tsx")).toEqual([])
})

describe("the clock of the server, which the use cases have from outside", () => {
  test.each([
    `import { useState } from "react"`,
    `import { apiGet } from "./api-client"`,
    `import { deviceNow } from "./device-clock"`,
    `export const read = () => window.performance`,
  ])("cannot have %s", async (code) => {
    expect(await violationsOf(code, "../../lib/server-clock.ts")).toHaveLength(1)
  })

  test("does not hold the rest of lib", async () => {
    expect(await violationsOf(`import { useState } from "react"`, "../../lib/device-clock.ts")).toEqual([])
  })
})

describe("what the match is made on top of", () => {
  test.each([
    ["sessions/attendance-panel.tsx", `import { matchQuery } from "../match/ui/match-queries"`],
    ["sessions/test-support.ts", `import type { Match } from "../match/application/match-gateway"`],
    ["lineup/next-lineup.tsx", `export const load = () => import("../match/ui/match-screen")`],
  ])("%s cannot have %s", async (file, code) => {
    expect(await violationsOf(code, `../${file}`)).toHaveLength(1)
  })

  test("has everything else", async () => {
    const code = `import { useState } from "react"\nimport { apiGet } from "../../lib/api-client"`

    expect(await violationsOf(code, "../sessions/session-screen.tsx")).toEqual([])
  })

  test("the squad, which the use cases import, holds to the same as them", async () => {
    expect(await violationsOf(`import { useState } from "react"`, "../lineup/squad.ts")).toHaveLength(1)
  })
})
