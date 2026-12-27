import { memoryAdapter } from "better-auth/adapters/memory"
import { beforeEach, describe, expect, it } from "vitest"
import type { Env } from "../../config/env.js"
import { withApiErrorBody } from "./presentation/auth-error-response.js"
import { createAuth } from "./infrastructure/better-auth/create-auth.js"

const ORIGIN = "http://localhost:8080"
const AUTH_URL = "http://localhost:5000/api/auth"

const env: Env = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://u:p@localhost/db",
  PORT: 5000,
  BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: ORIGIN,
  AUTH_IP_ADDRESS_HEADERS: ["x-forwarded-for"],
  UPLOADS_DIR: "uploads",
}

type Row = Record<string, unknown>

function emptyTables(): Record<string, Row[]> {
  return {
    user: [],
    session: [],
    account: [],
    verification: [],
    rateLimit: [],
    twoFactor: [],
  }
}

let tables: Record<string, Row[]>
let codes: Map<string, string>
let auth: ReturnType<typeof createAuth>

beforeEach(() => {
  tables = emptyTables()
  codes = new Map()
  auth = createAuth({
    database: memoryAdapter(tables),
    env,
    consumeSignInCodeQuota: { execute: async () => {} },
    deliverSignInCode: {
      execute: async ({ email, code }) => void codes.set(email, code),
    },
    translateDomainError: (error) => ({
      status: 400,
      body: { code: error.code, message: error.message },
    }),
  })
})

async function request(
  path: string,
  { cookie, body, method = "POST" }: RequestOptions = {}
): Promise<Response> {
  return withApiErrorBody(auth.handler)(
    new Request(`${AUTH_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        ...(cookie && { Cookie: cookie }),
      },
      ...(method !== "GET" && { body: JSON.stringify(body ?? {}) }),
    })
  )
}

interface RequestOptions {
  cookie?: string
  body?: Row
  method?: "GET" | "POST"
}

function cookieOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")
}

async function signIn(email: string, extra: Row = {}): Promise<Response> {
  await request("/email-otp/send-verification-otp", {
    body: { email, type: "sign-in" },
  })
  return request("/sign-in/email-otp", {
    body: { email, otp: codes.get(email), ...extra },
  })
}

async function signInAsSuperadmin(): Promise<string> {
  const email = "founder@example.com"
  const cookie = cookieOf(await signIn(email))
  const account = tables.user?.find((row) => row.email === email)
  Object.assign(account ?? {}, { role: "superadmin" })
  return cookie
}

interface PluginEndpoint {
  path?: string
  options: { method?: string | string[] }
}

function endpointsOf(pluginId: string): [string, "GET" | "POST"][] {
  const plugin = auth.options.plugins.find(({ id }) => id === pluginId)
  const endpoints = Object.values(plugin?.endpoints ?? {}) as PluginEndpoint[]
  return endpoints.flatMap(({ path, options }) =>
    path ? [[path, options.method === "GET" ? "GET" : "POST"]] : []
  )
}

describe("platform role", () => {
  it("gives a new account the user role", async () => {
    await signIn("player@example.com")

    expect(tables.user?.[0]).toMatchObject({ role: "user" })
  })

  it.each([{ role: "superadmin" }, { twoFactorEnabled: true }])(
    "never takes %o from the sign-in",
    async (extra) => {
      await signIn("player@example.com", extra)

      for (const account of tables.user ?? []) {
        expect(account).toMatchObject({ role: "user", twoFactorEnabled: false })
      }
    }
  )

  it.each([
    { role: "superadmin" },
    { twoFactorEnabled: true },
    { banned: true },
  ])("never takes %o from the account update", async (body) => {
    const cookie = cookieOf(await signIn("player@example.com"))

    const response = await request("/update-user", { cookie, body })

    expect(response.status).toBe(400)
    expect(tables.user?.[0]).toMatchObject({
      role: "user",
      twoFactorEnabled: false,
      banned: false,
    })
  })

  it.each(["user", "superadmin"])(
    "gives the %s role no permission, impersonation included (RN-194)",
    (role) => {
      const plugin = auth.options.plugins.find(({ id }) => id === "admin")
      const { roles } = plugin?.options as unknown as {
        roles: Record<string, { statements: Record<string, string[]> }>
      }

      expect(Object.keys(roles).sort()).toEqual(["superadmin", "user"])
      expect(Object.values(roles[role]?.statements ?? {}).flat()).toEqual([])
    }
  )
})

describe("plugin endpoints", () => {
  it("are found by the scan", () => {
    expect(endpointsOf("admin")).toHaveLength(15)
    expect(endpointsOf("two-factor").length).toBeGreaterThanOrEqual(8)
  })

  it.each(["admin", "two-factor"])(
    "of %s answer like an unknown route, even to the superadmin",
    async (pluginId) => {
      const cookie = await signInAsSuperadmin()
      const unknown = await request("/no-such-route", { cookie })
      const notFound = await unknown.text()

      for (const [path, method] of endpointsOf(pluginId)) {
        const response = await request(path, { cookie, method })

        expect(response.status, path).toBe(404)
        expect(await response.text(), path).toBe(notFound)
      }
    }
  )

  it.each([
    "/admin/set-role/",
    "/admin/set-role//",
    "//admin/set-role",
    "/admin//set-role",
    "/ADMIN/set-role",
    "/admin/SET-ROLE",
    "/%61dmin/set-role",
    "/admin/set%2Drole",
    "/admin%2Fset-role",
    "/x/../admin/set-role",
    "/x/%2e%2e/admin/set-role",
    "/admin/set-role?x=1",
    "/admin/set-role;x",
    "\\admin\\set-role",
  ])("stay closed under the address %s", async (address) => {
    const cookie = await signInAsSuperadmin()

    const response = await request(address, {
      cookie,
      body: { userId: tables.user?.[0]?.id, role: "user" },
    })

    expect(response.status).toBe(404)
    expect(tables.user?.[0]).toMatchObject({ role: "superadmin" })
  })

  it("are refused by route when the address filter is bypassed", async () => {
    const cookie = await signInAsSuperadmin()

    await expect(
      auth.api.impersonateUser({
        body: { userId: String(tables.user?.[0]?.id) },
        headers: new Headers({ cookie }),
      })
    ).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } })
  })
})
