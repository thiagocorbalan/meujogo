import { Body, Controller, Get, Module, Post } from "@nestjs/common"
import { ConfigModule } from "@nestjs/config"
import { NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { configureHttp } from "./configure-http.js"
import { AUTH_HTTP_HANDLER } from "./modules/auth/auth.module.js"

@Controller("echo")
class EchoController {
  @Get()
  ping() {
    return { ok: true }
  }

  @Post()
  echo(@Body() body: unknown) {
    return body
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      ignoreEnvFile: true,
      load: [() => ({ WEB_ORIGIN: "http://localhost:8080" })],
    }),
  ],
  controllers: [EchoController],
  providers: [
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
})
