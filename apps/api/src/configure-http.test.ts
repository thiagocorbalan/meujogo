import { Body, Controller, Get, Module, Param, Post } from "@nestjs/common"
import { ConfigModule } from "@nestjs/config"
import { APP_FILTER, NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { configureHttp } from "./configure-http.js"
import { AUTH_HTTP_HANDLER } from "./modules/auth/auth.module.js"
import { UnexpectedErrorFilter } from "./unexpected-error.filter.js"

@Controller("echo")
class EchoController {
  @Get()
  ping() {
    return { ok: true }
  }

  @Get(":id")
  read(@Param("id") id: string) {
    return { id }
  }

  @Post()
  echo(@Body() body: unknown) {
    return body
  }
}

@Controller("admin/things")
class AdminThingsController {
  @Get(":id")
  read() {
    return "open"
  }

  @Post(":id/close")
  close() {
    return "closed"
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      ignoreEnvFile: true,
      load: [() => ({ WEB_ORIGIN: "http://localhost:8080" })],
    }),
  ],
  controllers: [EchoController, AdminThingsController],
  providers: [
    { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
    {
      provide: AUTH_HTTP_HANDLER,
      useValue: async (request: Request) =>
        Response.json({ path: new URL(request.url).pathname }),
    },
  ],
})
class EchoModule {}

let app: NestExpressApplication | undefined

async function serve(): Promise<string> {
  app = await NestFactory.create<NestExpressApplication>(EchoModule, {
    bodyParser: false,
    logger: false,
  })
  configureHttp(app)
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

describe("configureHttp", () => {
  afterEach(async () => {
    await app?.close()
    app = undefined
  })

  it("hides the X-Powered-By header", async () => {
    const response = await fetch(`${await serve()}/echo`)

    expect(response.headers.get("x-powered-by")).toBeNull()
  })

  it("hands /api/auth/* to the auth handler with the full path", async () => {
    const response = await fetch(
      `${await serve()}/api/auth/sign-in/email-otp`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }
    )

    await expect(response.json()).resolves.toEqual({
      path: "/api/auth/sign-in/email-otp",
    })
  })

  it("still parses JSON for the Nest routes", async () => {
    const response = await fetch(`${await serve()}/echo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: 1 }),
    })

    await expect(response.json()).resolves.toEqual({ a: 1 })
  })

  it("allows only the web origin", async () => {
    const url = await serve()
    const preflight = (origin: string) =>
      fetch(`${url}/echo`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
      })

    const allowed = await preflight("http://localhost:8080")
    const refused = await preflight("http://evil.example")

    expect(allowed.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:8080"
    )
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true")
    expect(refused.headers.get("access-control-allow-origin")).toBeNull()
  })

  it("lets only the web origin say which account marked it", async () => {
    const url = await serve()
    const preflight = (origin: string) =>
      fetch(`${url}/echo`, {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": `content-type,${SENDER_ACCOUNT_HEADER.toLowerCase()}`,
        },
      })

    const allowed = await preflight("http://localhost:8080")
    const refused = await preflight("http://evil.example")

    expect(allowed.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:8080"
    )
    expect(allowed.headers.get("access-control-allow-headers")).toContain(
      SENDER_ACCOUNT_HEADER.toLowerCase()
    )
    expect(refused.headers.get("access-control-allow-origin")).toBeNull()
  })

  describe("with a malformed address", () => {
    async function send(url: string, method = "GET") {
      const response = await fetch(url, {
        method,
        headers: {
          Origin: "http://localhost:8080",
          "Content-Type": "application/json",
        },
        ...(method === "POST" && { body: "{not json" }),
      })
      const headers = new Map(response.headers)
      headers.delete("date")
      return { status: response.status, headers, text: await response.text() }
    }

    it.each([
      ["GET", "/admin/things/%"],
      ["GET", "/ADMIN/Things/%ff"],
      ["GET", "/admin/things/%E0%A4%A?page=1"],
      ["HEAD", "/admin/things/%"],
      ["POST", "/admin/things/%/close"],
    ])("answers %s %s like an unknown route", async (method, path) => {
      const url = await serve()
      const unknown = await send(`${url}/nothing-here`, "GET")
      const unknownAdmin = await send(`${url}/admin/nothing-here/%`, method)

      const refused = await send(`${url}${path}`, method)

      expect(refused).toEqual(unknownAdmin)
      expect(refused.status).toBe(404)
      if (method !== "HEAD") expect(refused).toEqual(unknown)
    })

    it("still answers 400 outside the admin", async () => {
      const url = await serve()

      expect((await send(`${url}/echo/%`)).status).toBe(400)
      expect((await send(`${url}/administration/%`)).status).toBe(404)
    })

    it("leaves a well formed address, and a malformed query, alone", async () => {
      const url = await serve()

      expect(await send(`${url}/admin/things/%C3%A9?q=%`)).toMatchObject({
        status: 200,
        text: "open",
      })
    })
  })
})
