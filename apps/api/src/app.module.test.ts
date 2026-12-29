import {
  Controller,
  Get,
  Post,
  RequestMethod,
  type INestApplication,
  type Type,
} from "@nestjs/common"
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants.js"
import { ModulesContainer } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { AdminController } from "./http/admin-controller.decorator.js"
import { AdminThrottlerGuard } from "./http/admin-throttler.guard.js"
import { AdminGuard } from "./http/admin.guard.js"
import {
  RecentSignInGuard,
  RequireRecentSignIn,
} from "./http/recent-sign-in.guard.js"
import { AUTHENTICATE_REQUEST } from "./kernel/authenticate-request.js"
import { NotEnoughDefaultVestsError } from "./kernel/default-vests.js"
import { UnauthenticatedError } from "./kernel/domain-error.js"
import {
  ImageQueueFullError,
  ImageTooLargeError,
  InvalidImageError,
} from "./kernel/image-errors.js"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "./modules/auth/domain/auth-errors.js"
import { AccountNameRequiredError } from "./modules/groups/domain/create-group-errors.js"
import {
  InvalidDefaultVenueError,
  SettingsBusyError,
} from "./modules/groups/domain/group-settings-errors.js"
import {
  MembersBusyError,
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "./modules/members/domain/member-errors.js"
import { PlayerHasHistoryError } from "./modules/players/domain/player-errors.js"
import { RulesBusyError } from "./modules/rules/domain/rules-errors.js"
import {
  DefaultVenueRequiredError,
  VenueArchivedError,
  VenueHasSessionsError,
  VenuesBusyError,
} from "./modules/venues/domain/venue-errors.js"

const ENV = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
  BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: "http://localhost:8080",
}

let failure: Error
let app: INestApplication
let url: string

beforeAll(async () => {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value)
  // The module validates the environment while it is being imported.
  const { AppModule } = await import("./app.module.js")
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AUTHENTICATE_REQUEST)
    .useValue({ execute: () => Promise.reject(failure) })
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/me`
})

afterAll(async () => {
  await app?.close()
  vi.unstubAllEnvs()
})

describe("AppModule images", () => {
  it("serves /uploads without asking for a session (RN-240)", async () => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/uploads/missing.webp", url))

    expect(response.status).toBe(404)
  })
})

describe("AppModule venues", () => {
  it("asks for a session on the venues of a group", async () => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/groups/racha/venues", url))

    expect(response.status).toBe(401)
  })
})

describe("AppModule members", () => {
  it.each([
    ["GET", "members"],
    ["PATCH", "members/1"],
    ["DELETE", "members/1"],
    ["DELETE", "members/1/player"],
    ["POST", "ownership-transfer"],
  ])("asks for a session on %s %s of a group", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(`/groups/racha/${path}`, url), {
      method,
    })

    expect(response.status).toBe(401)
  })
})

describe("AppModule group settings", () => {
  it.each(["GET", "PUT"])("asks for a session to %s", async (method) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/groups/racha/settings", url), {
      method,
    })

    expect(response.status).toBe(401)
  })
})

describe("AppModule group rules", () => {
  it.each([
    ["GET", "rules"],
    ["PUT", "rules"],
    ["POST", "rules/seen"],
  ])("asks for a session on %s %s", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(`/groups/racha/${path}`, url), {
      method,
    })

    expect(response.status).toBe(401)
  })
})

describe("AppModule error filters", () => {
  it.each([
    [new UnauthenticatedError(), 401, "unauthenticated"],
    [new SignInCodeRateLimitedError(), 429, "sign_in_code_rate_limited"],
    [new InvalidEmailAddressError(), 400, "invalid_email"],
    [new InvalidImageError(), 400, "invalid_image"],
    [new ImageTooLargeError(), 413, "image_too_large"],
    [new ImageQueueFullError(), 503, "image_queue_full"],
    [new PlayerHasHistoryError(), 409, "player_has_history"],
    [new AccountNameRequiredError(), 409, "account_name_required"],
    [new InvalidDefaultVenueError(), 400, "invalid_default_venue"],
    [new SettingsBusyError(), 503, "settings_busy"],
    [new NotEnoughDefaultVestsError({}), 400, "not_enough_default_vests"],
    [new DefaultVenueRequiredError(), 409, "default_venue_required"],
    [new VenueHasSessionsError(), 409, "venue_has_sessions"],
    [new VenueArchivedError(), 409, "venue_archived"],
    [new VenuesBusyError(), 503, "venues_busy"],
    [new OwnerIsProtectedError(), 409, "owner_is_protected"],
    [new OnlyOwnerManagesAdminsError(), 403, "only_owner_manages_admins"],
    [new MembersBusyError(), 503, "members_busy"],
    [new RulesBusyError(), 503, "rules_busy"],
    [new Error("boom"), 500, "internal_error"],
  ])("answer %o with %i and %s", async (error, status, code) => {
    failure = error

    const response = await fetch(url)

    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject({ code })
  })

  it.each([
    [new InvalidEmailAddressError(), "Informe um e-mail válido."],
    [new InvalidImageError(), "Só imagem, até 5 MB."],
    [
      new ImageQueueFullError(),
      "Muitas imagens chegando ao mesmo tempo. Tente de novo em instantes.",
    ],
    [new ImageTooLargeError(), "Só imagem, até 5 MB."],
    [
      new PlayerHasHistoryError(),
      "Este jogador tem jogos no histórico. Dá para inativar.",
    ],
    [
      new NotEnoughDefaultVestsError({}),
      "Faltam cores para o máximo de times do grupo.",
    ],
    [
      new VenuesBusyError(),
      "Muita coisa mudando nas quadras agora. Tenta de novo.",
    ],
    [
      new OwnerIsProtectedError(),
      "O dono não pode ser alterado nem removido. Antes, ele precisa passar o grupo.",
    ],
    [new OnlyOwnerManagesAdminsError(), "Só o dono mexe em admins."],
    [
      new MembersBusyError(),
      "Muita coisa mudando nos membros agora. Tenta de novo.",
    ],
  ])("use the text of %o", async (error, message) => {
    failure = error

    expect(await (await fetch(url)).json()).toMatchObject({ message })
  })
})

interface Route {
  method: string
  path: string
  classGuards: unknown[]
  handlerGuards: unknown[]
}

const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value]

const read = (key: string, target: object) =>
  listOf(Reflect.getMetadata(key, target))

function joinPath(...parts: unknown[]): string {
  const segments = parts.flatMap((part) => String(part).split("/"))
  return `/${segments.filter(Boolean).join("/")}`
}

function routesOf(controller: Type): Route[] {
  const prototype = controller.prototype as Record<string, unknown>
  return Object.getOwnPropertyNames(prototype).flatMap((name) => {
    const handler = prototype[name]
    if (typeof handler !== "function") return []
    const [verb] = read(METHOD_METADATA, handler)
    if (verb === undefined) return []
    return read(PATH_METADATA, controller).flatMap((prefix) =>
      read(PATH_METADATA, handler).map((path) => ({
        method: RequestMethod[verb as RequestMethod],
        path: joinPath(prefix, path),
        classGuards: read(GUARDS_METADATA, controller),
        handlerGuards: read(GUARDS_METADATA, handler),
      }))
    )
  })
}

function registeredControllers(): Type[] {
  return [...app.get(ModulesContainer).values()].flatMap((module) =>
    [...module.controllers.values()].map(({ metatype }) => metatype as Type)
  )
}

/** The router ignores case, and a leading param or wildcard also takes /admin. */
function reachesAdmin({ path }: Pick<Route, "path">): boolean {
  const [first = ""] = decodeURIComponent(path)
    .toLowerCase()
    .split("/")
    .slice(1)
  return first === "admin" || /[:*{(]/.test(first)
}

function isProtected({ method, classGuards, handlerGuards }: Route): boolean {
  const isGuarded =
    classGuards[0] === AdminGuard && classGuards[1] === AdminThrottlerGuard
  return (
    isGuarded && (method === "GET" || handlerGuards.includes(RecentSignInGuard))
  )
}

function expressRoutes(): string[] {
  const { router } = app.getHttpAdapter().getInstance() as {
    router: {
      stack: { route?: { path: string; methods: Record<string, boolean> } }[]
    }
  }
  return router.stack.flatMap(({ route }) =>
    route
      ? Object.keys(route.methods).map(
          (method) => `${method.toUpperCase()} ${joinPath(route.path)}`
        )
      : []
  )
}

describe("AppModule admin routes (RN-191)", () => {
  it("are all known to the scan", () => {
    const scanned = registeredControllers()
      .flatMap(routesOf)
      .map(({ method, path }) => `${method} ${path}`)

    expect(scanned).toEqual(
      expect.arrayContaining(["GET /admin/ping", "POST /admin/ping"])
    )
    expect(scanned.sort()).toEqual(expressRoutes().sort())
  })

  it("all have the admin guard, and the recent login to write", () => {
    const open = registeredControllers()
      .flatMap(routesOf)
      .filter(reachesAdmin)
      .filter((route) => !isProtected(route))

    expect(open).toEqual([])
  })

  it("would be caught without protection", () => {
    @Controller("admin/bare")
    class Bare {
      @Get()
      read() {}
    }
    @Controller()
    class PrefixInHandler {
      @Get("Admin/x")
      read() {}
    }
    @Controller(":anything")
    class Param {
      @Get("ping")
      read() {}
    }
    @AdminController("stale")
    class WriteWithoutRecentSignIn {
      @Post()
      write() {}
    }
    @AdminController("fine")
    class Fine {
      @Get()
      read() {}

      @Post()
      @RequireRecentSignIn()
      write() {}
    }
    const isCaught = (controller: Type) =>
      routesOf(controller).some(
        (route) => reachesAdmin(route) && !isProtected(route)
      )

    expect(
      [Bare, PrefixInHandler, Param, WriteWithoutRecentSignIn].map(isCaught)
    ).toEqual([true, true, true, true])
    expect(isCaught(Fine)).toBe(false)
  })

  it.each(["GET", "POST"])(
    "answer %s /admin/ping without a session like an unknown route",
    async (method) => {
      const unknown = await fetch(new URL("/admin/unknown", url), { method })
      const response = await fetch(new URL("/admin/ping", url), { method })

      expect(response.status).toBe(404)
      expect(await response.text()).toBe(await unknown.text())
    }
  )
})
