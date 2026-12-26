import {
  Controller,
  Get,
  SetMetadata,
  UseGuards,
  type INestApplication,
} from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { groupRoleSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { AUTHENTICATE_REQUEST } from "../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../kernel/domain-error.js"
import {
  AUTHORIZE_GROUP_MEMBER,
  type AuthorizeGroupMember,
  type GroupAccess,
} from "../kernel/group-access.js"
import {
  GROUP_ROLES,
  hasMinimumRole,
  type GroupRole,
} from "../kernel/group-role.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { CurrentGroup } from "./current-group.decorator.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { GroupRoleGuard, MINIMUM_GROUP_ROLE } from "./group-role.guard.js"
import { RequireGroupRole } from "./require-group-role.decorator.js"
import { SessionGuard } from "./session.guard.js"

@Controller("groups")
class GuardedController {
  @Get(":slug/player")
  @RequireGroupRole("player")
  player(@CurrentGroup() group: GroupAccess) {
    return group
  }

  @Get(":slug/moderator")
  @RequireGroupRole("moderator")
  moderator(@CurrentGroup() group: GroupAccess) {
    return group
  }

  @Get(":slug/admin")
  @RequireGroupRole("admin")
  admin(@CurrentGroup() group: GroupAccess) {
    return group
  }

  @Get(":slug/owner")
  @RequireGroupRole("owner")
  owner(@CurrentGroup() group: GroupAccess) {
    return group
  }

  @Get(":slug/without-role")
  @UseGuards(SessionGuard, GroupRoleGuard)
  withoutRole() {
    return "open"
  }

  @Get(":slug/without-session")
  @SetMetadata(MINIMUM_GROUP_ROLE, "player")
  @UseGuards(GroupRoleGuard)
  withoutSession() {
    return "open"
  }

  @Get("without-slug")
  @RequireGroupRole("player")
  withoutSlug() {
    return "open"
  }
}

class FakeAuthorizer implements AuthorizeGroupMember {
  role: GroupRole | null = null
  readonly received: Parameters<AuthorizeGroupMember["execute"]>[0][] = []

  async execute(input: Parameters<AuthorizeGroupMember["execute"]>[0]) {
    this.received.push(input)
    if (!this.role) throw new NotFoundError()
    if (!hasMinimumRole(this.role, input.minimumRole)) {
      throw new ForbiddenError()
    }
    return accessWith(this.role)
  }
}

function accessWith(role: GroupRole): GroupAccess {
  return { groupId: "group_1", slug: "racha", memberId: "member_1", role }
}

const authorizer = new FakeAuthorizer()
let app: INestApplication
let url: string

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [GuardedController],
    providers: [
      {
        provide: AUTHENTICATE_REQUEST,
        useValue: {
          execute: async (headers: Headers) => {
            if (!headers.has("cookie")) throw new UnauthenticatedError()
            return { id: "user_1", name: null, email: "a@b.co", image: null }
          },
        },
      },
      { provide: AUTHORIZE_GROUP_MEMBER, useValue: authorizer },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter() },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterAll(async () => {
  await app.close()
})

beforeEach(() => {
  authorizer.role = null
  authorizer.received.length = 0
})

async function request(path: string, headers: Record<string, string>) {
  const response = await fetch(`${url}${path}`, { headers })
  const body = (await response.json()) as Record<string, unknown>
  return { status: response.status, body }
}

const get = (path: string) => request(path, { cookie: "session=abc" })
const getSignedOut = (path: string) => request(path, {})

const PAIRS = [
  ["player", { player: 200, moderator: 403, admin: 403, owner: 403 }],
  ["moderator", { player: 200, moderator: 200, admin: 403, owner: 403 }],
  ["admin", { player: 200, moderator: 200, admin: 200, owner: 403 }],
  ["owner", { player: 200, moderator: 200, admin: 200, owner: 200 }],
] as const

const CASES = PAIRS.flatMap(([role, statuses]) =>
  GROUP_ROLES.map((minimum) => [role, minimum, statuses[minimum]] as const)
)

describe("RequireGroupRole (RN-001, RN-002)", () => {
  it.each(CASES)("%s on a route for %s: %i", async (role, minimum, status) => {
    authorizer.role = role

    const response = await get(`/groups/racha/${minimum}`)

    expect(response.status).toBe(status)
    if (status === 200) expect(response.body).toEqual(accessWith(role))
    else expect(response.body.code).toBe("forbidden")
    expect(authorizer.received).toEqual([
      { slug: "racha", userId: "user_1", minimumRole: minimum },
    ])
  })

  it.each(GROUP_ROLES)(
    "answers 404 to who is not a member on a route for %s",
    async (minimum) => {
      const response = await get(`/groups/racha/${minimum}`)

      expect(response.status).toBe(404)
      expect(response.body.code).toBe("not_found")
    }
  )

  it.each(GROUP_ROLES)(
    "answers 401 without a session on a route for %s, before looking at the group",
    async (minimum) => {
      const response = await getSignedOut(`/groups/racha/${minimum}`)

      expect(response.status).toBe(401)
      expect(response.body.code).toBe("unauthenticated")
      expect(authorizer.received).toEqual([])
    }
  )

  it.each([
    "/groups/racha/without-role",
    "/groups/racha/without-session",
    "/groups/without-slug",
  ])("fails closed on the misconfigured route %s", async (path) => {
    authorizer.role = "owner"

    const response = await get(path)

    expect(response.status).toBe(500)
    expect(response.body.code).toBe("internal_error")
    expect(authorizer.received).toEqual([])
  })
})

describe("group roles", () => {
  it("are the same in the kernel and in the contract", () => {
    expect([...GROUP_ROLES].sort()).toEqual([...groupRoleSchema.options].sort())
  })
})
