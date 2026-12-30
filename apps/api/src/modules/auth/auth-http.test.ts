import { memoryAdapter } from "better-auth/adapters/memory"
import { meSchema } from "@meujogo/shared"
import { Logger } from "@nestjs/common"
import { DrizzleQueryError } from "drizzle-orm"
import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Env } from "../../config/env.js"
import { toDomainErrorResponse } from "../../http/domain-error-response.js"
import { AcceptTotpCode } from "./application/accept-totp-code.js"
import { AuthorizeTotpEnrollment } from "./application/authorize-totp-enrollment.js"
import { ConsumeTotpAttempt } from "./application/consume-totp-attempt.js"
import { AccessWindow } from "./domain/access-window.js"
import { TOTP_ATTEMPT_RATE_LIMIT } from "./domain/totp.js"
import { BetterAuthForgetSession } from "./infrastructure/better-auth-forget-session.js"
import {
  BetterAuthSessionReader,
  withoutRenewal,
} from "./infrastructure/better-auth-session-reader.js"
import { concealTwoFactorRoutes } from "./presentation/conceal-two-factor-routes.js"
import { AUTH_ERROR_RESPONSES } from "./presentation/auth-error-responses.js"
import { withApiErrorBody } from "./presentation/with-api-error-body.js"
import { withPostgresRefusals } from "./infrastructure/better-auth/auth-database.js"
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
  ADMIN_ACCESS_WINDOW_SECONDS: 900,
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
let attempts: Map<string, number>
let auth: ReturnType<typeof createAuth>
let handler: (request: Request) => Promise<Response>

function totpUseCases() {
  const usedCodes = new Set<string>()
  const limiter = {
    async consume(userId: string) {
      const count = (attempts.get(userId) ?? 0) + 1
      if (count > TOTP_ATTEMPT_RATE_LIMIT.max) return false
      attempts.set(userId, count)
      return true
    },
    async reset(userId: string) {
      attempts.delete(userId)
    },
  }
  const codes = {
    async claim(userId: string, code: string) {
      const isNew = !usedCodes.has(`${userId}:${code}`)
      usedCodes.add(`${userId}:${code}`)
      return isNew
    },
  }
  return {
    authorizeEnrollment: new AuthorizeTotpEnrollment(
      new AccessWindow(900, () => Date.now())
    ),
    consumeAttempt: new ConsumeTotpAttempt(limiter),
    acceptCode: new AcceptTotpCode(limiter, codes),
  }
}

type AuthDatabase = ReturnType<typeof memoryAdapter>

function serveWith(database: AuthDatabase, extra: Partial<Env> = {}) {
  auth = createAuth({
    database,
    env: { ...env, ...extra },
    consumeSignInCodeQuota: { execute: async () => {} },
    deliverSignInCode: {
      execute: async ({ email, code }) => void codes.set(email, code),
    },
    totp: totpUseCases(),
    translateDomainError: (error) =>
      toDomainErrorResponse(error, AUTH_ERROR_RESPONSES),
  })
  handler = withApiErrorBody(
    concealTwoFactorRoutes(auth.handler, new BetterAuthSessionReader(auth.api))
  )
}

beforeEach(() => {
  tables = emptyTables()
  attempts = new Map()
  codes = new Map()
  serveWith(memoryAdapter(tables))
})

async function request(
  path: string,
  {
    cookie,
    body,
    method = "POST",
    ip = "203.0.113.1",
    headers,
  }: RequestOptions = {}
): Promise<Response> {
  return handler(
    new Request(`${AUTH_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        "X-Forwarded-For": ip,
        ...(cookie && { Cookie: cookie }),
        ...headers,
      },
      ...(method !== "GET" && { body: JSON.stringify(body ?? {}) }),
    })
  )
}

interface RequestOptions {
  cookie?: string
  body?: Row
  method?: "GET" | "POST"
  ip?: string
  headers?: Record<string, string>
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
  Object.assign(accountOf(email), { role: "superadmin" })
  return cookie
}

function accountOf(email: string): Row {
  return tables.user?.find((row) => row.email === email) ?? {}
}

const OPEN_TOTP_PATHS = ["/two-factor/enable", "/two-factor/verify-totp"]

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

describe("the limit of an address, shared by who is on the same Wi-Fi", () => {
  const email = "player@example.com"
  const readSession = (cookie?: string) =>
    request("/get-session", { method: "GET", cookie })
  const readMany = async (cookie: string) => {
    for (let sent = 0; sent < 300; sent += 1) {
      expect((await readSession(cookie)).status).toBe(200)
    }
  }

  it("does not hold who reads the own session", async () => {
    const cookie = cookieOf(await signIn(email))

    await readMany(cookie)

    expect(await (await readSession(cookie)).json()).toMatchObject({
      user: { email },
    })
  })

  it("gives no session to a token whose signature is not ours", async () => {
    const cookie = cookieOf(await signIn(email))
    const [name] = cookie.split("=")
    const token = String(tables.session?.[0]?.token)

    for (const forged of [token, `${token}.${"A".repeat(43)}=`]) {
      const response = await readSession(
        `${String(name)}=${encodeURIComponent(forged)}`
      )
      expect(await response.json()).toBeNull()
    }
  })

  it.each([
    [
      "asking for a code",
      "/email-otp/send-verification-otp",
      { email, type: "sign-in" },
      3,
    ],
    [
      "signing in with a code",
      "/sign-in/email-otp",
      { email, otp: "000000" },
      10,
    ],
    [
      "checking a code",
      "/email-otp/check-verification-otp",
      { email, otp: "000000", type: "sign-in" },
      10,
    ],
    ["checking the second factor", "/two-factor/verify-totp", {}, 100],
  ])(
    "still holds %s, whatever was read before",
    async (_what, path, body, max) => {
      const cookie = await signInAsSuperadmin()
      tables.rateLimit = []
      await readMany(cookie)

      for (let sent = 0; sent < max; sent += 1) {
        expect((await request(path, { cookie, body })).status).not.toBe(429)
        // The second factor has a lower limit too, per account.
        attempts.clear()
      }

      expect((await request(path, { cookie, body })).status).toBe(429)
    }
  )

  it("still holds the other reads", async () => {
    const cookie = cookieOf(await signIn(email))
    const list = () => request("/list-sessions", { method: "GET", cookie })
    for (let sent = 0; sent < 100; sent += 1) {
      expect((await list()).status).toBe(200)
    }

    expect((await list()).status).toBe(429)
  })
})

describe("deleting an account", () => {
  it.each([
    ["POST", "/delete-user"],
    ["GET", "/delete-user/callback?token=any"],
  ] as const)(
    "has no way of its own in Better Auth: %s %s",
    async (method, path) => {
      const cookie = cookieOf(await signIn("player@example.com"))

      const response = await request(path, { method, cookie })

      expect(response.status).toBe(404)
      expect(tables.user).toHaveLength(1)
    }
  )

  it("takes the cookie out of the browser even with the session already gone", async () => {
    const response = await signIn("player@example.com")
    const names = response.headers
      .getSetCookie()
      .map((cookie) => cookie.split("=")[0])
    tables.user = []
    tables.session = []

    const cleared = await new BetterAuthForgetSession(auth.api).execute(
      new Headers({ cookie: cookieOf(response) })
    )

    for (const name of names) {
      expect(cleared).toContainEqual(
        expect.stringMatching(new RegExp(`^${name}=; .*Max-Age=0`))
      )
    }
  })
})

describe("Google", () => {
  beforeEach(() => {
    serveWith(memoryAdapter(tables), {
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
    })
  })

  it("starts a login without keeping who asks for it", async () => {
    const cookie = cookieOf(await signIn("player@example.com"))

    const response = await request("/sign-in/social", {
      cookie,
      body: { provider: "google", callbackURL: ORIGIN },
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      url: expect.stringMatching(/^https:\/\/accounts\.google\.com\//),
    })
    expect(tables.verification).toHaveLength(1)
    expect(JSON.stringify(tables.verification)).not.toContain(
      "player@example.com"
    )
  })

  it("is never linked by a route of its own, which would keep the e-mail", async () => {
    const cookie = cookieOf(await signIn("player@example.com"))

    const response = await request("/link-social", {
      cookie,
      body: { provider: "google", callbackURL: ORIGIN },
    })

    expect(response.status).toBe(404)
    expect(tables.verification).toEqual([])
  })
})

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
    { name: "a".repeat(61) },
    { image: "https://example.com/x.png" },
  ])("never takes %o from the closed account update", async (body) => {
    const cookie = cookieOf(await signIn("player@example.com"))

    const before = structuredClone(tables.user)

    const response = await request("/update-user", { cookie, body })

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ code: "not_found" })
    expect(tables.user).toEqual(before)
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

describe("sign-up by code (RN-230)", () => {
  it.each([
    { name: "a".repeat(61) },
    { image: "not-a-url" },
    { name: "Guga", image: "https://example.com/x.png" },
  ])("creates the account without the profile in %j", async (profile) => {
    const response = await signIn("player@example.com", profile)

    expect(response.status).toBe(200)
    expect(tables.user).toHaveLength(1)
    expect(tables.user?.[0]).toMatchObject({
      email: "player@example.com",
      emailVerified: true,
      name: "",
      image: null,
    })
    const session = await new BetterAuthSessionReader(auth.api).read(
      new Headers({ cookie: cookieOf(response) })
    )
    expect(meSchema.parse(session?.user)).toMatchObject({
      name: null,
      image: null,
    })
  })

  it("keeps the profile of an account that already exists", async () => {
    await signIn("player@example.com")
    const profile = { name: "Guga", image: "https://example.com/guga.png" }
    Object.assign(accountOf("player@example.com"), profile)

    await signIn("player@example.com", { name: "x", image: "x" })

    expect(accountOf("player@example.com")).toMatchObject(profile)
  })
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
        if (OPEN_TOTP_PATHS.includes(path)) continue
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

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
const STEP_MS = 30_000
const MINUTE = 60_000

function decodeBase32(text: string): Buffer {
  const bits = [...text]
    .map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, "0"))
    .join("")
  const bytes = bits.match(/.{8}/g) ?? []
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)))
}

/** RFC 6238, written apart from the library under test. */
function totpAt(secret: string, moment = Date.now()): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(moment / STEP_MS)))
  const digest = createHmac("sha1", decodeBase32(secret))
    .update(counter)
    .digest()
  const offset = (digest.at(-1) ?? 0) & 15
  const number = digest.readUInt32BE(offset) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, "0")
}

function wrongCode(secret: string): string {
  const valid = [-1, 0, 1].map((step) =>
    totpAt(secret, Date.now() + step * STEP_MS)
  )
  return ["000000", "111111", "222222", "333333"].find(
    (code) => !valid.includes(code)
  ) as string
}

const verify = (cookie: string, code: string, ip?: string) =>
  request("/two-factor/verify-totp", { cookie, body: { code }, ip })

async function startEnrollment(cookie: string): Promise<string> {
  const response = await request("/two-factor/enable", { cookie })
  expect(response.status).toBe(200)
  const { totpURI } = (await response.json()) as { totpURI: string }
  expect(new URL(totpURI).searchParams.get("issuer")).toBe("Meu Jogo")
  return new URL(totpURI).searchParams.get("secret") ?? ""
}

async function enroll() {
  const signedIn = await signInAsSuperadmin()
  const secret = await startEnrollment(signedIn)
  const confirmed = await verify(signedIn, totpAt(secret))
  expect(confirmed.status).toBe(200)
  return { secret, cookie: cookieOf(confirmed), replaced: signedIn }
}

const sessions = () => tables.session ?? []

function advance(milliseconds: number) {
  vi.setSystemTime(Date.now() + milliseconds)
}

describe("TOTP", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("marks the new session when the enrollment is confirmed, keeping the login date", async () => {
    const signedIn = await signInAsSuperadmin()
    const signedInAt = sessions()[0]?.createdAt
    advance(5 * MINUTE)
    const secret = await startEnrollment(signedIn)

    const response = await verify(signedIn, totpAt(secret))

    expect(response.status).toBe(200)
    expect(accountOf("founder@example.com").twoFactorEnabled).toBe(true)
    expect(sessions()).toEqual([
      expect.objectContaining({
        createdAt: signedInAt,
        totpVerifiedAt: new Date(),
      }),
    ])
    const me = await request("/get-session", {
      cookie: cookieOf(response),
      method: "GET",
    })
    expect(await me.json()).toMatchObject({
      user: { twoFactorEnabled: true },
    })
  })

  it("marks only the session of the request", async () => {
    const { secret, cookie } = await enroll()
    const other = cookieOf(await signIn("founder@example.com"))
    const verifiedAt = sessions()[0]?.totpVerifiedAt
    expect(sessions()[1]?.totpVerifiedAt ?? null).toBeNull()

    advance(2 * MINUTE)
    expect((await verify(other, totpAt(secret))).status).toBe(200)

    expect(sessions()[0]?.totpVerifiedAt).toEqual(verifiedAt)
    expect(sessions()[1]?.totpVerifiedAt).toEqual(new Date())
    expect(cookie).not.toBe(other)
  })

  it("does not mark the session on a wrong code", async () => {
    const { secret, cookie } = await enroll()
    const verifiedAt = sessions()[0]?.totpVerifiedAt
    advance(2 * MINUTE)

    const response = await verify(cookie, wrongCode(secret))

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      code: "invalid_totp_code",
      message: "Código errado.",
    })
    expect(sessions()[0]?.totpVerifiedAt).toEqual(verifiedAt)
  })

  it("refuses a code already used, in any session (RFC 6238 §5.2)", async () => {
    const { secret } = await enroll()
    const stolen = cookieOf(await signIn("founder@example.com"))

    const response = await verify(stolen, totpAt(secret))

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: "invalid_totp_code" })
    expect(sessions()[1]?.totpVerifiedAt ?? null).toBeNull()
  })

  it("does not confirm the enrollment with a wrong code", async () => {
    const cookie = await signInAsSuperadmin()
    const secret = await startEnrollment(cookie)

    expect((await verify(cookie, wrongCode(secret))).status).toBe(401)
    expect(accountOf("founder@example.com").twoFactorEnabled).toBe(false)
  })

  it("asks for a new login to enroll after 15 minutes", async () => {
    const cookie = await signInAsSuperadmin()
    advance(15 * MINUTE)

    const response = await request("/two-factor/enable", { cookie })

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: "reauth_required" })
    expect(tables.twoFactor).toEqual([])
  })

  it("never replaces a confirmed authenticator", async () => {
    const { cookie } = await enroll()
    const stored = tables.twoFactor?.[0]?.secret

    const response = await request("/two-factor/enable", { cookie })

    expect(response.status).toBe(400)
    expect(tables.twoFactor).toHaveLength(1)
    expect(tables.twoFactor?.[0]?.secret).toBe(stored)
  })

  it("replaces the key while the enrollment is not confirmed", async () => {
    const cookie = await signInAsSuperadmin()
    const abandoned = await startEnrollment(cookie)
    const secret = await startEnrollment(cookie)

    expect(secret).not.toBe(abandoned)
    expect(tables.twoFactor).toHaveLength(1)
    expect((await verify(cookie, totpAt(abandoned))).status).toBe(401)
    expect((await verify(cookie, totpAt(secret))).status).toBe(200)
  })

  it("answers a conflict to who loses the race to enroll", async () => {
    const memory = memoryAdapter(tables)
    serveWith(
      withPostgresRefusals((options) => {
        const adapter = memory(options)
        const create: typeof adapter.create = (input) => {
          if (input.model !== "twoFactor") return adapter.create(input)
          throw new DrizzleQueryError(
            "insert",
            [],
            Object.assign(new Error("duplicate key"), { code: "23505" })
          )
        }
        return { ...adapter, create }
      })
    )
    const cookie = await signInAsSuperadmin()

    const response = await request("/two-factor/enable", { cookie })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "conflict" })
  })

  it("never enables a second factor without the authenticator", async () => {
    const cookie = await signInAsSuperadmin()

    const response = await request("/two-factor/enable", {
      cookie,
      body: { method: "otp" },
    })

    expect(response.status).toBe(400)
    expect(accountOf("founder@example.com").twoFactorEnabled).toBe(false)
  })

  it("limits the codes per account, even from other addresses and sessions", async () => {
    const { secret, cookie } = await enroll()
    const other = cookieOf(await signIn("founder@example.com"))
    advance(2 * MINUTE)
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const from = attempt % 2 ? cookie : other
      const ip = `203.0.113.${attempt + 10}`
      expect((await verify(from, wrongCode(secret), ip)).status).toBe(401)
    }

    const response = await verify(cookie, totpAt(secret), "203.0.113.99")

    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({
      code: "totp_rate_limited",
      message: "Muitas tentativas. Espera um pouco e tenta de novo.",
    })
  })

  it("starts the count again after a right code", async () => {
    const { secret, cookie } = await enroll()
    advance(2 * MINUTE)
    await verify(cookie, wrongCode(secret))

    await verify(cookie, totpAt(secret))

    expect(attempts.size).toBe(0)
  })

  it.each([
    ["/update-session", { totpVerifiedAt: "2026-12-26T12:00:00Z" }],
    ["/update-session", { totpVerifiedAt: new Date(), name: "x" }],
    ["/update-session", { createdAt: new Date() }],
    ["/update-user", { totpVerifiedAt: new Date() }],
  ])("keeps the session dates out of %s", async (path, body) => {
    const cookie = await signInAsSuperadmin()
    const { createdAt } = sessions()[0] ?? {}
    advance(MINUTE)

    await request(path, { cookie, body })

    expect(sessions()[0]?.createdAt).toEqual(createdAt)
    expect(sessions()[0]?.totpVerifiedAt ?? null).toBeNull()
  })

  it.each(["/refresh-token", "/get-access-token"])(
    "keeps %s closed, so a session never yields a new Google login",
    async (path) => {
      const cookie = await signInAsSuperadmin()

      const response = await request(path, {
        cookie,
        body: { providerId: "google" },
      })

      expect(response.status).toBe(404)
      expect(await response.json()).toMatchObject({ code: "not_found" })
    }
  )

  it("keeps the secret and the codes out of the log", async () => {
    const lines: string[] = []
    const capture = (...parts: unknown[]) => void lines.push(parts.join(" "))
    for (const level of ["debug", "log", "warn", "error"] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation(capture)
      vi.spyOn(console, level).mockImplementation(capture)
    }

    const { secret, cookie } = await enroll()
    await verify(cookie, wrongCode(secret))
    // An unknown provider makes the library log through the same path.
    await request("/sign-in/social", { cookie, body: { provider: "google" } })

    const log = lines.join("\n")
    expect(log).toContain("Provider not found")
    expect(log).not.toContain(secret)
    expect(log).not.toContain(decodeBase32(secret).toString())
    expect(log).not.toContain(totpAt(secret))
    expect(log).not.toContain(wrongCode(secret))
  })
})

describe("TOTP routes for anyone else", () => {
  const VARIANTS: [string, RequestOptions][] = [
    ["a valid body", { body: { code: "123456" } }],
    ["an invalid body", { body: { code: 1 } }],
    ["another content type", { headers: { "Content-Type": "text/plain" } }],
    ["a foreign origin", { headers: { Origin: "http://evil.example" } }],
  ]
  const CASES = OPEN_TOTP_PATHS.flatMap((path) =>
    VARIANTS.flatMap(([name, options]) =>
      ["signed out", "a player"].map(
        (who) => [path, who, name, options] as const
      )
    )
  )

  it.each(CASES)(
    "%s to %s with %s is an unknown route",
    async (path, who, _name, options) => {
      const cookie =
        who === "a player"
          ? cookieOf(await signIn("player@example.com"))
          : undefined

      const unknown = await request("/two-factor-x", { cookie, ...options })
      const response = await request(path, { cookie, ...options })

      expect(response.status).toBe(404)
      expect([...response.headers]).toEqual([...unknown.headers])
      expect(await response.text()).toBe(await unknown.text())
    }
  )

  // The pause clears the common limit of an unknown route, but not the 15 minutes of verify-totp.
  it.each([
    ["/two-factor/enable", 4, 0],
    ["/two-factor/verify-totp", 101, 11_000],
  ])(
    "%s never gives itself away by its own rate limit",
    async (path, requests, pause) => {
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() })
      const statuses = new Set<number>()

      for (let sent = 0; sent < requests; sent += 1) {
        statuses.add((await request(path, { body: { code: "1" } })).status)
        advance(pause)
      }
      vi.useRealTimers()

      expect([...statuses]).toEqual([404])
      expect(attempts.size).toBe(0)
    }
  )

  it.each([
    ["enableTwoFactor", {}],
    ["verifyTOTP", { code: "123456" }],
  ] as const)("%s is also refused by the route itself", async (name, body) => {
    const cookie = cookieOf(await signIn("player@example.com"))
    const call = auth.api[name] as (input: object) => Promise<unknown>

    await expect(
      call({ body, headers: new Headers({ cookie }) })
    ).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found" } })
  })
})

describe("reading a session that is already in use", () => {
  const DAY_MS = 24 * 60 * 60 * 1000

  async function signedIn() {
    const cookie = cookieOf(await signIn("player@example.com"))
    const [session] = tables.session ?? []
    if (!session) throw new Error("Nobody signed in")
    const headers = new Headers({ cookie })
    return {
      session,
      renewing: () => new BetterAuthSessionReader(auth.api).read(headers),
      confirming: () =>
        new BetterAuthSessionReader(withoutRenewal(auth.api)).read(headers),
    }
  }

  it("confirms it without renewing it, unlike a request", async () => {
    const { session, renewing, confirming } = await signedIn()
    const expiresAt = new Date(Date.now() + 2 * DAY_MS)
    session.expiresAt = expiresAt

    expect((await confirming())?.user.email).toBe("player@example.com")
    expect(session.expiresAt).toEqual(expiresAt)

    await renewing()
    expect(session.expiresAt).not.toEqual(expiresAt)
  })

  it("does not confirm one that expired", async () => {
    const { session, confirming } = await signedIn()
    session.expiresAt = new Date(Date.now() - 1)

    await expect(confirming()).resolves.toBeNull()
  })

  it("does not confirm one that was revoked", async () => {
    const { confirming } = await signedIn()
    tables.session = []

    await expect(confirming()).resolves.toBeNull()
  })

  it.each([
    ["for good", null, false],
    ["until tomorrow", DAY_MS, false],
    ["until yesterday", -DAY_MS, true],
  ])("takes an account banned %s", async (_until, banLeft, isAccepted) => {
    const { renewing, confirming } = await signedIn()
    Object.assign(accountOf("player@example.com"), {
      banned: true,
      banExpires: banLeft === null ? null : new Date(Date.now() + banLeft),
    })

    expect((await renewing()) !== null).toBe(isAccepted)
    expect((await confirming()) !== null).toBe(isAccepted)
  })
})
