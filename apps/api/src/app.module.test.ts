import {
  Controller,
  Get,
  Post,
  RequestMethod,
  UseGuards,
  type INestApplication,
  type Type,
} from "@nestjs/common"
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants.js"
import { ModulesContainer } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { AppModule } from "./app.module.js"
import { AdminAuditInterceptor } from "./http/admin-audit.interceptor.js"
import { AdminController } from "./http/admin-controller.decorator.js"
import { AdminThrottlerGuard } from "./http/admin-throttler.guard.js"
import { AdminGuard } from "./http/admin.guard.js"
import {
  AuditedAction,
  auditedActionOf,
  changesState,
} from "./http/audited-action.decorator.js"
import {
  RecentSignInGuard,
  RequireRecentSignIn,
} from "./http/recent-sign-in.guard.js"
import { RequireGroupRole } from "./http/require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "./http/require-sender-with-group-role.decorator.js"
import { SenderAccountGuard } from "./http/sender-account.guard.js"
import { SenderChangedError } from "./http/sender-changed.error.js"
import { SessionGuard } from "./http/session.guard.js"
import { GroupRoleGuard } from "./http/group-role.guard.js"
import { AccountNameRequiredError } from "./kernel/account-name-required.error.js"
import { AUTHENTICATE_REQUEST } from "./kernel/authenticate-request.js"
import { NotEnoughDefaultVestsError } from "./kernel/default-vests.js"
import { UnauthenticatedError } from "./kernel/domain-error.js"
import {
  ImageQueueFullError,
  ImageTooLargeError,
  InvalidImageError,
} from "./kernel/image-errors.js"
import { VenueArchivedError } from "./kernel/venue-archived.error.js"
import {
  AccountBusyError,
  AccountDeletionChangedError,
  AccountInGameError,
  OwnerMustTransferGroupError,
  SuperadminIsProtectedError,
} from "./modules/account/domain/account-errors.js"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "./modules/auth/domain/auth-errors.js"
import {
  FlagExistsError,
  FlagInUseError,
  FlagsBusyError,
} from "./modules/flags/domain/flag-errors.js"
import {
  GroupLimitReachedError,
  GroupsBusyError,
} from "./modules/groups/domain/create-group-errors.js"
import {
  InvalidDefaultVenueError,
  SettingsBusyError,
} from "./modules/groups/domain/group-settings-errors.js"
import {
  GroupUnavailableError,
  InviteBusyError,
  InviteExpiredError,
  PlayerAlreadyClaimedError,
  RequestAlreadyAnsweredError,
  RulesChangedError,
} from "./modules/invites/domain/invite-errors.js"
import { LiveUpdatesUnavailableError } from "./modules/live/domain/live-errors.js"
import {
  AlreadyOwnsGroupError,
  MembersBusyError,
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "./modules/members/domain/member-errors.js"
import {
  PlayerHasHistoryError,
  PlayerRemovedError,
  PlayerRequestedError,
} from "./modules/players/domain/player-errors.js"
import { RulesBusyError } from "./modules/rules/domain/rules-errors.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SeasonsBusyError,
} from "./modules/seasons/domain/season-errors.js"
import {
  AnswerDeadlinePassedError,
  GoalkeeperLimitReachedError,
  InvalidTransitionError,
  NoOpenSpotError,
  SessionAlreadyExistsError,
  SessionAlreadyStartedError,
  SessionBusyError,
  SessionInProgressError,
  SessionSameDayError,
} from "./modules/sessions/domain/session-errors.js"
import {
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  MatchNotRunningError,
  OnlyAdminBeforeTimeError,
  SameTeamError,
  TooManyPausesError,
} from "./modules/sessions/domain/match-errors.js"
import {
  DefaultVenueRequiredError,
  VenueHasSessionsError,
  VenuesBusyError,
} from "./modules/venues/domain/venue-errors.js"

// The module validates the environment while it is being imported.
vi.hoisted(() => {
  const env = {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
    BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
    BETTER_AUTH_URL: "http://localhost:5000",
    WEB_ORIGIN: "http://localhost:8080",
  }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
})

let failure: Error
let app: INestApplication
let url: string

beforeAll(async () => {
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

describe("AppModule seasons", () => {
  it.each([
    ["GET", "seasons"],
    ["GET", "seasons/1/ranking"],
    ["GET", "seasons/1/closing-preview"],
    ["POST", "seasons/1/close"],
  ])("asks for a session on %s %s of a group", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(`/groups/racha/${path}`, url), {
      method,
    })

    expect(response.status).toBe(401)
  })
})

describe("AppModule sessions", () => {
  it.each([
    ["GET", "sessions/current"],
    ["POST", "sessions"],
    ["GET", "sessions/1"],
    ["POST", "sessions/1/cancel"],
    ["GET", "sessions/1/events"],
    ["GET", "sessions/1/attendance"],
    ["PUT", "sessions/1/attendance/me"],
    ["PUT", "sessions/1/attendance/1"],
    ["POST", "sessions/1/queue/promote"],
    ["POST", "sessions/1/matches"],
    ["GET", "sessions/1/matches/1"],
    ["POST", "sessions/1/matches/1/pause"],
    ["POST", "sessions/1/matches/1/resume"],
    ["POST", "sessions/1/matches/1/finish"],
  ])("asks for a session on %s %s of a group", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(`/groups/racha/${path}`, url), {
      method,
    })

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

describe("AppModule invites", () => {
  it.each([
    ["GET", "/groups/racha/invite"],
    ["POST", "/groups/racha/invite"],
    ["GET", "/groups/racha/join-requests"],
    ["POST", "/groups/racha/join-requests/1/approve"],
    ["POST", "/groups/racha/join-requests/1/decline"],
    ["GET", "/me/join-requests"],
    ["GET", "/invites/any/options"],
    ["POST", "/invites/any/join"],
  ])("asks for a session on %s %s", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(path, url), { method })

    expect(response.status).toBe(401)
  })

  it("answers a malformed link without a session and without the database", async () => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/invites/any", url))

    expect(response.status).toBe(410)
    expect(await response.json()).toEqual({
      code: "invite_expired",
      message: "Convite expirado, peça um novo ao organizador",
    })
  })
})

describe("AppModule account", () => {
  it.each([
    ["GET", "/me/account"],
    ["DELETE", "/me"],
  ])("asks for a session on %s %s", async (method, path) => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL(path, url), { method })

    expect(response.status).toBe(401)
  })
})

describe("AppModule error filters", () => {
  it.each([
    [new OwnerMustTransferGroupError([]), 409, "owner_must_transfer_group"],
    [new SuperadminIsProtectedError(), 409, "superadmin_is_protected"],
    [new AccountBusyError(), 503, "account_busy"],
    [new AccountDeletionChangedError(), 409, "account_deletion_changed"],
    [new UnauthenticatedError(), 401, "unauthenticated"],
    [new Error("boom"), 500, "internal_error"],
  ])("answer %o in the account with %i and %s", async (error, status, code) => {
    failure = error

    const response = await fetch(url, { method: "DELETE" })

    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject({ code })
  })

  it("answer the same code with the text of the place", async () => {
    const messageOf = async (method: string) => {
      const response = await fetch(url, { method })
      expect(response.status).toBe(409)
      const body = await response.json()
      expect(body).toMatchObject({ code: "session_in_progress" })
      return (body as { message: string }).message
    }

    failure = new SessionInProgressError()
    expect(await messageOf("GET")).toBe("Tem um jogo rolando agora.")
    failure = new AccountInGameError()
    expect(await messageOf("DELETE")).toBe(
      "Você está num jogo em andamento. Dá para excluir a conta quando ele acabar."
    )
  })

  it.each([
    [new UnauthenticatedError(), 401, "unauthenticated"],
    [new SignInCodeRateLimitedError(), 429, "sign_in_code_rate_limited"],
    [new InvalidEmailAddressError(), 400, "invalid_email"],
    [new InvalidImageError(), 400, "invalid_image"],
    [new ImageTooLargeError(), 413, "image_too_large"],
    [new ImageQueueFullError(), 503, "image_queue_full"],
    [new PlayerHasHistoryError(), 409, "player_has_history"],
    [new AccountNameRequiredError(), 409, "account_name_required"],
    [new GroupLimitReachedError(), 409, "group_limit_reached"],
    [new GroupsBusyError(), 503, "groups_busy"],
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
    [new AlreadyOwnsGroupError(), 409, "already_owns_group"],
    [new RulesBusyError(), 503, "rules_busy"],
    [new PlayerRequestedError(), 409, "player_requested"],
    [new PlayerRemovedError(), 409, "player_removed"],
    [new InviteExpiredError(), 410, "invite_expired"],
    [new GroupUnavailableError(), 410, "group_unavailable"],
    [new PlayerAlreadyClaimedError(), 409, "player_already_claimed"],
    [new RulesChangedError(), 409, "rules_changed"],
    [new RequestAlreadyAnsweredError(), 409, "request_already_answered"],
    [new InviteBusyError(), 503, "invite_busy"],
    [new FlagExistsError(), 409, "flag_exists"],
    [new FlagInUseError(), 409, "flag_in_use"],
    [new FlagsBusyError(), 503, "flags_busy"],
    [new SeasonAlreadyClosedError(), 409, "season_already_closed"],
    [new SeasonWithoutSessionsError(), 409, "season_without_sessions"],
    [new SeasonsBusyError(), 503, "seasons_busy"],
    [new SessionSameDayError(new Date()), 409, "session_same_day"],
    [new SessionAlreadyExistsError(), 409, "session_already_exists"],
    [new SessionInProgressError(), 409, "session_in_progress"],
    [new SessionAlreadyStartedError(), 409, "session_already_started"],
    [new InvalidTransitionError(), 409, "invalid_transition"],
    [new SessionBusyError(), 503, "session_busy"],
    [new SenderChangedError(), 409, "sender_changed"],
    [new GoalkeeperLimitReachedError(2), 409, "goalkeeper_limit_reached"],
    [new AnswerDeadlinePassedError(), 409, "answer_deadline_passed"],
    [new NoOpenSpotError(), 409, "no_open_spot"],
    [new MatchInProgressError(), 409, "match_in_progress"],
    [new MatchLimitReachedError(), 409, "match_limit_reached"],
    [new SameTeamError(), 409, "same_team"],
    [new EmptyTeamError("Time Azul"), 409, "empty_team"],
    [new TooManyPausesError(), 409, "too_many_pauses"],
    [new MatchNotRunningError(), 409, "match_not_running"],
    [new OnlyAdminBeforeTimeError(), 403, "only_admin_before_time"],
    [new LiveUpdatesUnavailableError(), 503, "live_updates_unavailable"],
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
      "Não dá para alterar nem remover o dono. Antes, essa pessoa precisa passar o grupo.",
    ],
    [new OnlyOwnerManagesAdminsError(), "Só o dono mexe em admins."],
    [new VenueArchivedError(), "Essa quadra está arquivada. Desarquive antes."],
    [new InvalidTransitionError(), "Isso não dá mais para fazer neste jogo."],
    [new GoalkeeperLimitReachedError(2), "Máximo de 2 goleiros."],
    [
      new SessionBusyError(),
      "Muita gente mexendo neste jogo agora. Tenta de novo.",
    ],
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
  classInterceptors: unknown[]
  handler: object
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
        classInterceptors: read(INTERCEPTORS_METADATA, controller),
        handler,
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

function isProtected(route: Route): boolean {
  const { classGuards, handlerGuards, classInterceptors, handler } = route
  const isGuarded =
    classGuards[0] === AdminGuard && classGuards[1] === AdminThrottlerGuard
  return (
    isGuarded &&
    classInterceptors.includes(AdminAuditInterceptor) &&
    (!changesState(handler) || handlerGuards.includes(RecentSignInGuard)) &&
    declaresItsLine(route)
  )
}

/** A write needs the declaration, and a declared param has to be in the path. */
function declaresItsLine({ path, handler }: Route): boolean {
  const declaration = auditedActionOf(handler)
  if (!declaration) return !changesState(handler)
  const { target } = declaration
  return !("param" in target) || path.split("/").includes(`:${target.param}`)
}

function expressRoutes(): string[] {
  const { router } = app.getHttpAdapter().getInstance() as {
    router: {
      stack: { route?: { path: string; methods: Record<string, boolean> } }[]
    }
  }
  const routes = router.stack.flatMap(({ route }) =>
    route
      ? Object.keys(route.methods).map(
          (method) => `${method.toUpperCase()} ${joinPath(route.path)}`
        )
      : []
  )
  // A middleware bound to a controller takes one more entry on the same route.
  return [...new Set(routes)]
}

describe("AppModule admin routes (RN-191)", () => {
  it("are all known to the scan", () => {
    const scanned = registeredControllers()
      .flatMap(routesOf)
      .map(({ method, path }) => `${method} ${path}`)

    expect(scanned).toEqual(
      expect.arrayContaining([
        "GET /admin/audit",
        "GET /admin/flags",
        "POST /admin/flags",
        "PATCH /admin/flags/:key",
        "DELETE /admin/flags/:key",
        "PUT /admin/flags/:key/groups/:groupId",
        "DELETE /admin/flags/:key/groups/:groupId",
        "GET /admin/ping",
        "POST /admin/ping",
      ])
    )
    expect(scanned.sort()).toEqual(expressRoutes().sort())
  })

  it("all have the guard and the log, and the recent login and the declaration to write", () => {
    const open = registeredControllers()
      .flatMap(routesOf)
      .filter(reachesAdmin)
      .filter((route) => !isProtected(route))

    expect(open).toEqual([])
  })

  it("would be caught without protection", () => {
    const declaration = {
      action: "test",
      target: { type: "platform", id: "test" },
    }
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
      @AuditedAction(declaration)
      write() {}
    }
    @AdminController("silent")
    class WriteWithoutDeclaration {
      @Post()
      @RequireRecentSignIn()
      write() {}
    }
    @AdminController("typo")
    class WriteWithUnknownParam {
      @Post(":id")
      @RequireRecentSignIn()
      @AuditedAction({ ...declaration, target: { type: "x", param: "key" } })
      write() {}
    }
    @Controller("admin/unlogged")
    @UseGuards(AdminGuard, AdminThrottlerGuard)
    class WithoutInterceptor {
      @Get()
      read() {}
    }
    @AdminController("fine")
    class Fine {
      @Get()
      read() {}

      @Post(":id")
      @RequireRecentSignIn()
      @AuditedAction({ ...declaration, target: { type: "x", param: "id" } })
      write() {}
    }
    const isCaught = (controller: Type) =>
      routesOf(controller).some(
        (route) => reachesAdmin(route) && !isProtected(route)
      )

    expect(
      [
        Bare,
        PrefixInHandler,
        Param,
        WriteWithoutRecentSignIn,
        WriteWithoutDeclaration,
        WriteWithUnknownParam,
        WithoutInterceptor,
      ].filter((controller) => !isCaught(controller))
    ).toEqual([])
    expect(isCaught(Fine)).toBe(false)
  })

  it.each([
    ["GET", "/admin/ping"],
    ["POST", "/admin/ping"],
    ["GET", "/admin/audit"],
    ["GET", "/admin/flags"],
    ["POST", "/admin/flags"],
    ["PATCH", "/admin/flags/teste_flag"],
    ["DELETE", "/admin/flags/teste_flag"],
    ["PUT", "/admin/flags/teste_flag/groups/1"],
    ["DELETE", "/admin/flags/teste_flag/groups/1"],
  ])(
    "answer %s %s without a session like an unknown route",
    async (method, path) => {
      const unknown = await fetch(new URL("/admin/unknown", url), { method })
      const response = await fetch(new URL(path, url), { method })

      expect(response.status).toBe(404)
      expect(await response.text()).toBe(await unknown.text())
    }
  )
})

/** What changes a session and never waits in a device to be sent. */
const SENT_AT_ONCE = [
  "DELETE /champion-photo",
  "POST /cancel",
  "POST /close",
  "POST /draw/preview",
  "POST /matches",
  "POST /matches/:matchId/rotation",
  "POST /queue/promote",
  "POST /reopen",
  "POST /substitutions",
  "POST /teams",
  "PUT /attendance/:playerId",
  "PUT /attendance/me",
  "PUT /champion-photo",
  "PUT /draw",
  "PUT /matches/:matchId/queue-team",
  "PUT /setup",
]

const SESSION_PATH = "/groups/:slug/sessions/:sessionId"

/** Session, sender and only then the role: before the sender, nothing of the group is read. */
function asksForSender({ classGuards, handlerGuards }: Route): boolean {
  const [session, sender, role] = [...classGuards, ...handlerGuards]
  return (
    session === SessionGuard &&
    sender === SenderAccountGuard &&
    role === GroupRoleGuard
  )
}

function sentWithoutSender(controllers: readonly Type[]): string[] {
  return controllers
    .flatMap(routesOf)
    .filter(({ method, path }) => {
      return method !== "GET" && path.startsWith(`${SESSION_PATH}/`)
    })
    .filter((route) => !asksForSender(route))
    .map(({ method, path }) => `${method} ${path.slice(SESSION_PATH.length)}`)
    .sort()
}

describe("AppModule routes of the match that is played", () => {
  it("all ask which account marked it, and only the known ones do not", () => {
    expect(sentWithoutSender(registeredControllers())).toEqual(SENT_AT_ONCE)
  })

  it("would be caught without it, or with the role read first", () => {
    @Controller(`${SESSION_PATH}/matches/:matchId`)
    class Live {
      @Post("corner")
      @RequireGroupRole("moderator")
      withoutSender() {}

      @Post("throw-in")
      @RequireSenderWithGroupRole("moderator")
      withSender() {}
    }
    @Controller(`${SESSION_PATH}/shots`)
    @RequireGroupRole("player")
    class RoleFirst {
      @Post()
      @RequireSenderWithGroupRole("moderator")
      shoot() {}
    }

    expect(sentWithoutSender([Live, RoleFirst])).toEqual([
      "POST /matches/:matchId/corner",
      "POST /shots",
    ])
  })
})
