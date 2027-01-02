import { describe, expect, it } from "vitest"
import { validateEnv } from "./env.js"

const DATABASE_URL = "postgres://meujogo:meujogo@localhost:5433/meujogo"
const SECRET = "x".repeat(32)

const devEnv = {
  DATABASE_URL,
  BETTER_AUTH_SECRET: SECRET,
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: "http://localhost:8080",
}

const productionEnv = {
  ...devEnv,
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://api.meujogo.app",
  WEB_ORIGIN: "https://meujogo.app",
  GOOGLE_CLIENT_ID: "google-id",
  GOOGLE_CLIENT_SECRET: "google-secret",
  RESEND_API_KEY: "re_key",
  EMAIL_FROM: "Meu Jogo <codigo@meujogo.app>",
  AUTH_IP_ADDRESS_HEADERS: "cf-connecting-ip",
  UPLOADS_DIR: "/var/lib/meujogo/uploads",
  PRIVATE_UPLOADS_DIR: "/var/lib/meujogo/private",
}

function without(env: Record<string, string>, name: string) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => key !== name))
}

function messageOf(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    return (error as Error).message
  }
  return ""
}

describe("validateEnv", () => {
  it("accepts a development env and fills the defaults", () => {
    expect(validateEnv(devEnv)).toEqual({
      ...devEnv,
      NODE_ENV: "development",
      PORT: 5000,
      AUTH_IP_ADDRESS_HEADERS: ["x-forwarded-for"],
      UPLOADS_DIR: "uploads",
      ADMIN_ACCESS_WINDOW_SECONDS: 900,
    })
  })

  it("only shortens the admin access window (RN-191)", () => {
    const read = (ADMIN_ACCESS_WINDOW_SECONDS: string) =>
      validateEnv({ ...devEnv, ADMIN_ACCESS_WINDOW_SECONDS })
        .ADMIN_ACCESS_WINDOW_SECONDS

    expect(read("1")).toBe(1)
    expect(read("60")).toBe(60)
    expect(read("900")).toBe(900)
    expect(read("")).toBe(900)
  })

  it.each(["0", "-1", "901", "1.5", "abc", " ", "Infinity"])(
    "refuses %o as the admin access window",
    (ADMIN_ACCESS_WINDOW_SECONDS) => {
      expect(() =>
        validateEnv({ ...devEnv, ADMIN_ACCESS_WINDOW_SECONDS })
      ).toThrow(/ADMIN_ACCESS_WINDOW_SECONDS/)
    }
  )

  it("reads PRIVATE_UPLOADS_DIR, which development does not need", () => {
    const read = (PRIVATE_UPLOADS_DIR: string) =>
      validateEnv({ ...devEnv, PRIVATE_UPLOADS_DIR }).PRIVATE_UPLOADS_DIR

    expect(read("/data/private")).toBe("/data/private")
    expect(read("")).toBeUndefined()
  })

  it("reads UPLOADS_DIR and falls back to the default when empty", () => {
    const read = (UPLOADS_DIR: string) =>
      validateEnv({ ...devEnv, UPLOADS_DIR }).UPLOADS_DIR

    expect(read("/var/lib/meujogo/uploads")).toBe("/var/lib/meujogo/uploads")
    expect(read("")).toBe("uploads")
  })

  it("parses PORT as a number", () => {
    expect(validateEnv({ ...devEnv, PORT: "5001" }).PORT).toBe(5001)
  })

  it("accepts the postgresql scheme", () => {
    const url = "postgresql://u:p@db:5432/app"
    expect(validateEnv({ ...devEnv, DATABASE_URL: url }).DATABASE_URL).toBe(url)
  })

  it("fails without DATABASE_URL", () => {
    expect(() => validateEnv(without(devEnv, "DATABASE_URL"))).toThrow(
      /DATABASE_URL/
    )
  })

  it("fails when DATABASE_URL is not a postgres URL", () => {
    expect(() =>
      validateEnv({ ...devEnv, DATABASE_URL: "mysql://u:p@h/db" })
    ).toThrow(/DATABASE_URL/)
    expect(() => validateEnv({ ...devEnv, DATABASE_URL: "" })).toThrow(
      /DATABASE_URL/
    )
  })

  it("fails when PORT is not a port number", () => {
    expect(() => validateEnv({ ...devEnv, PORT: "abc" })).toThrow(/PORT/)
  })

  it("fails when NODE_ENV is unknown", () => {
    expect(() => validateEnv({ ...devEnv, NODE_ENV: "staging" })).toThrow(
      /NODE_ENV/
    )
  })

  it("fails with a secret shorter than 32 characters", () => {
    expect(() =>
      validateEnv({ ...devEnv, BETTER_AUTH_SECRET: "x".repeat(31) })
    ).toThrow(/BETTER_AUTH_SECRET/)
  })

  it.each(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "WEB_ORIGIN"] as const)(
    "fails without %s",
    (name) => {
      expect(() => validateEnv(without(devEnv, name))).toThrow(new RegExp(name))
    }
  )

  it("fails when the auth URLs are not URLs", () => {
    expect(() => validateEnv({ ...devEnv, WEB_ORIGIN: "localhost" })).toThrow(
      /WEB_ORIGIN/
    )
    expect(() =>
      validateEnv({ ...devEnv, BETTER_AUTH_URL: "not a url" })
    ).toThrow(/BETTER_AUTH_URL/)
  })

  it("treats empty optional variables as unset in development", () => {
    const env = validateEnv({
      ...devEnv,
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      AUTH_COOKIE_DOMAIN: "",
    })
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined()
    expect(env.RESEND_API_KEY).toBeUndefined()
    expect(env.AUTH_COOKIE_DOMAIN).toBeUndefined()
  })

  it("reads the SMTP server", () => {
    const env = validateEnv({
      ...devEnv,
      SMTP_HOST: "localhost",
      SMTP_PORT: "1025",
    })
    expect(env.SMTP_HOST).toBe("localhost")
    expect(env.SMTP_PORT).toBe(1025)
  })

  it("treats empty SMTP variables as unset, in production too", () => {
    for (const base of [devEnv, productionEnv]) {
      const env = validateEnv({ ...base, SMTP_HOST: "", SMTP_PORT: "" })
      expect(env.SMTP_HOST).toBeUndefined()
      expect(env.SMTP_PORT).toBeUndefined()
    }
  })

  it.each([
    [{ SMTP_HOST: "localhost" }, "SMTP_PORT"],
    [{ SMTP_HOST: "localhost", SMTP_PORT: "" }, "SMTP_PORT"],
    [{ SMTP_PORT: "1025" }, "SMTP_HOST"],
  ])("with only %o, fails naming %s", (smtp, missing) => {
    expect(messageOf(() => validateEnv({ ...devEnv, ...smtp }))).toBe(
      `Invalid environment variables: ${missing}`
    )
  })

  it.each(["0", "65536", "10.5", "abc"])(
    "refuses %o as the SMTP port",
    (SMTP_PORT) => {
      expect(() =>
        validateEnv({ ...devEnv, SMTP_HOST: "localhost", SMTP_PORT })
      ).toThrow(/SMTP_PORT/)
    }
  )

  it.each([
    [{ SMTP_HOST: "mail.internal" }, "SMTP_HOST"],
    [{ SMTP_PORT: "1025" }, "SMTP_PORT"],
    [{ SMTP_HOST: "mail.internal", SMTP_PORT: "1025" }, "SMTP_HOST, SMTP_PORT"],
  ])("refuses %o in production, naming only %s", (smtp, names) => {
    expect(messageOf(() => validateEnv({ ...productionEnv, ...smtp }))).toBe(
      `Invalid environment variables: ${names}`
    )
  })

  it("reads the IP headers as a comma-separated list", () => {
    expect(
      validateEnv({
        ...devEnv,
        AUTH_IP_ADDRESS_HEADERS: " cf-connecting-ip , x-real-ip ",
      }).AUTH_IP_ADDRESS_HEADERS
    ).toEqual(["cf-connecting-ip", "x-real-ip"])
  })

  it("defaults the IP header to x-forwarded-for when empty", () => {
    expect(
      validateEnv({ ...devEnv, AUTH_IP_ADDRESS_HEADERS: "" })
        .AUTH_IP_ADDRESS_HEADERS
    ).toEqual(["x-forwarded-for"])
  })

  it.each(["BETTER_AUTH_URL", "WEB_ORIGIN"] as const)(
    "fails in production when %s is not https",
    (name) => {
      expect(() =>
        validateEnv({ ...productionEnv, [name]: "http://meujogo.app" })
      ).toThrow(new RegExp(name))
    }
  )

  it("accepts a complete production env", () => {
    expect(validateEnv(productionEnv).NODE_ENV).toBe("production")
  })

  it.each([
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "AUTH_IP_ADDRESS_HEADERS",
    "UPLOADS_DIR",
    "PRIVATE_UPLOADS_DIR",
  ] as const)("fails in production without %s", (name) => {
    expect(() => validateEnv(without(productionEnv, name))).toThrow(
      new RegExp(name)
    )
  })

  it.each([
    ["/data/uploads", "/data/uploads"],
    ["/data/uploads", "/data/uploads/private"],
    ["/data/uploads", "/data/other/../uploads/private/"],
    ["/data/private/uploads", "/data/private"],
    ["uploads", "./uploads/private"],
  ])(
    "fails in production with the public images in %s and the private in %s",
    (UPLOADS_DIR, PRIVATE_UPLOADS_DIR) => {
      const folders = { UPLOADS_DIR, PRIVATE_UPLOADS_DIR }

      expect(
        messageOf(() => validateEnv({ ...productionEnv, ...folders }))
      ).toBe("Invalid environment variables: PRIVATE_UPLOADS_DIR")
      expect(() => validateEnv({ ...devEnv, ...folders })).not.toThrow()
    }
  )

  it.each(["/data/uploads-private", "/data/..uploads"])(
    "accepts the private images in %s, next to the public ones",
    (PRIVATE_UPLOADS_DIR) => {
      expect(() =>
        validateEnv({
          ...{ ...productionEnv, UPLOADS_DIR: "/data/uploads" },
          PRIVATE_UPLOADS_DIR,
        })
      ).not.toThrow()
    }
  )

  it("never echoes variable values in the error", () => {
    const message = messageOf(() =>
      validateEnv({
        ...devEnv,
        DATABASE_URL: "mysql://root:hunter2@h/db",
        BETTER_AUTH_SECRET: "short-s3cr3t",
        PORT: "not-a-port-xyz",
      })
    )
    expect(message).toMatch(/DATABASE_URL/)
    expect(message).toMatch(/BETTER_AUTH_SECRET/)
    expect(message).not.toContain("hunter2")
    expect(message).not.toContain("short-s3cr3t")
    expect(message).not.toContain("not-a-port-xyz")
  })
})
