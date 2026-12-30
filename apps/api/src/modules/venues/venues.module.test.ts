import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import {
  DEFAULT_VEST_SET,
  VEST_PALETTE,
  apiErrorSchema,
  venueListSchema,
  venueSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../kernel/group-role.js"
import { OPEN_GAMES } from "../../kernel/open-games.js"
import type { VenueRef } from "../../kernel/venue-vests.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  VENUE_REPOSITORY,
  type GroupVenues,
  type VenueRepository,
} from "./application/ports/venue-repository.js"
import { VenueHasSessionsError } from "./domain/venue-errors.js"
import type { NewVenue, Venue, VenueChanges } from "./domain/venue.js"
import { VENUE_ERROR_RESPONSES } from "./presentation/venue-error-responses.js"
import { VenuesModule } from "./venues.module.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

const TWO_COLORS = DEFAULT_VEST_SET.slice(0, 2)

type Row = Venue & { groupId: string }

class InMemoryVenues implements VenueRepository {
  rows: Row[] = []
  withSessions = new Set<string>()
  maxTeams = 3

  async list(groupId: string) {
    return this.rows.filter((row) => row.groupId === groupId)
  }

  change<Result>(
    groupId: string,
    work: (venues: GroupVenues) => Promise<Result>
  ) {
    return work(new InMemoryGroupVenues(this, groupId))
  }
}

class InMemoryGroupVenues implements GroupVenues {
  constructor(
    private readonly all: InMemoryVenues,
    private readonly groupId: string
  ) {}

  get maxTeams() {
    return this.all.maxTeams
  }

  async hasDefault() {
    return (await this.all.list(this.groupId)).some((row) => row.isDefault)
  }

  async find(venueId: string) {
    const rows = await this.all.list(this.groupId)
    return rows.find(({ id }) => id === venueId) ?? null
  }

  async create(venue: NewVenue) {
    const row = {
      ...venue,
      groupId: this.groupId,
      id: `3f0c2b1e-8a4d-4c6f-9b7e-${String(this.all.rows.length).padStart(12, "0")}`,
      archivedAt: null,
    }
    this.all.rows.push(row)
    return row
  }

  async update(venueId: string, changes: VenueChanges) {
    const row = await this.find(venueId)
    if (!row) throw new Error("No such venue")
    return Object.assign(row, changes)
  }

  async unmarkDefault() {
    for (const row of await this.all.list(this.groupId)) {
      Object.assign(row, { isDefault: false })
    }
  }

  async delete(venueId: string) {
    if (this.all.withSessions.has(venueId)) throw new VenueHasSessionsError()
    this.all.rows = this.all.rows.filter(({ id }) => id !== venueId)
  }
}

let venues: InMemoryVenues
/** The venue of each time that its open games were told. */
let told: VenueRef[]
let app: INestApplication
let url: string

beforeEach(async () => {
  venues = new InMemoryVenues()
  told = []
  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: OPEN_GAMES,
      useValue: { venueChanged: (venue: VenueRef) => told.push(venue) },
    },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: {
        execute: async (headers: Headers) => {
          const id = headers.get("cookie")
          if (!id) throw new UnauthenticatedError()
          return { id, name: null, email: `${id}@example.com`, image: null }
        },
      },
    },
    {
      provide: AUTHORIZE_GROUP_MEMBER,
      useValue: {
        execute: async (input: {
          slug: string
          userId: string
          minimumRole: GroupRole
        }) => {
          const role = ROLES[input.userId]
          if (!role) throw new NotFoundError()
          if (!hasMinimumRole(role, input.minimumRole)) {
            throw new ForbiddenError()
          }
          return {
            groupId: input.slug,
            slug: input.slug,
            memberId: "member_1",
            role,
          }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, VenuesModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(VENUE_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(VENUE_REPOSITORY)
    .useValue(venues)
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(
  account: string | null,
  method: string,
  path: string,
  body?: unknown,
  slug = "racha"
) {
  const response = await fetch(`${url}/groups/${slug}/venues${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

async function register(name: string, extra: Partial<Row> = {}) {
  const { body } = await send("ana", "POST", "", {
    name,
    vestSet: DEFAULT_VEST_SET,
  })
  const row = venues.rows.find(({ id }) => id === body.id)
  return Object.assign(row as Row, extra)
}

function defaultNames() {
  return venues.rows
    .filter(({ isDefault }) => isDefault)
    .map(({ name }) => name)
}

describe("roles (RN-001, RN-002)", () => {
  const ADMIN_ROUTES = [
    ["POST", "", { name: "Nova", vestSet: DEFAULT_VEST_SET }],
    ["PATCH", "/:id", { name: "Outra" }],
    ["POST", "/:id/default", undefined],
    ["POST", "/:id/archive", undefined],
    ["POST", "/:id/unarchive", undefined],
    ["DELETE", "/:id", undefined],
  ] as const

  it.each(ADMIN_ROUTES)(
    "%s %s is only for admins",
    async (method, path, body) => {
      await register("Padrão")
      const { id } = await register("Arena")
      const before = structuredClone(venues.rows)
      const target = path.replace(":id", id)

      for (const [account, status] of [
        [null, 401],
        ["stranger", 404],
        ["pedro", 403],
        ["mila", 403],
      ] as const) {
        expect((await send(account, method, target, body)).status).toBe(status)
      }
      expect(venues.rows).toEqual(before)
      expect((await send("ana", method, target, body)).status).toBeLessThan(300)
    }
  )

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 200],
    ["mila", 200],
    ["ana", 200],
    ["olga", 200],
  ])("%s reads the list with %i", async (account, status) => {
    expect((await send(account, "GET", "")).status).toBe(status)
  })

  it.each([
    ["PATCH", "", { name: "Outra" }],
    ["PATCH", "", { vestSet: [] }],
    ["POST", "/default", undefined],
    ["POST", "/archive", undefined],
    ["POST", "/unarchive", undefined],
    ["DELETE", "", undefined],
  ])(
    "%s /:id%s %j answers the same 404 to another group, unknown and malformed ids",
    async (method, suffix, body) => {
      await register("Padrão")
      const { id } = await register("Arena")
      const before = structuredClone(venues.rows)
      const call = (target: string, slug?: string) =>
        send("ana", method, `/${target}${suffix}`, body, slug)

      const ofAnotherGroup = await call(id, "other")

      expect(ofAnotherGroup.status).toBe(404)
      expect(ofAnotherGroup.body.code).toBe("not_found")
      expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
      expect(await call("1")).toEqual(ofAnotherGroup)
      expect(await call("%00")).toEqual(ofAnotherGroup)
      expect(venues.rows).toEqual(before)
    }
  )
})

describe("GET venues", () => {
  it("lists active and archived ones, only from the group", async () => {
    await register("Arena")
    await register("Antiga", { archivedAt: new Date(), name: null })
    await send(
      "ana",
      "POST",
      "",
      { name: "De fora", vestSet: DEFAULT_VEST_SET },
      "other"
    )

    const { status, body } = await send("pedro", "GET", "")

    expect(status).toBe(200)
    expect(venueListSchema.parse(body)).toEqual(body)
    expect(body.venues).toMatchObject([
      { name: "Arena", isDefault: true, isArchived: false },
      { name: null, isDefault: false, isArchived: true },
    ])
    expect(JSON.stringify(body)).not.toMatch(/groupId|archivedAt|lat|lng/)
  })
})

describe("POST venues (UC-32)", () => {
  it("creates the first venue as the default, and the next ones not", async () => {
    const { status, body } = await send("ana", "POST", "", {
      name: " Arena ",
      address: "Rua A, 10",
      mapsUrl: "https://maps.app.goo.gl/abc",
      vestSet: DEFAULT_VEST_SET,
    })

    expect(status).toBe(201)
    expect(venueSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: expect.any(String),
      name: "Arena",
      address: "Rua A, 10",
      mapsUrl: "https://maps.app.goo.gl/abc",
      vestSet: DEFAULT_VEST_SET,
      isDefault: true,
      isArchived: false,
    })

    const second = await send("ana", "POST", "", {
      name: "Outra",
      vestSet: DEFAULT_VEST_SET,
      isDefault: true,
    })
    expect(second.body).toMatchObject({
      isDefault: false,
      address: null,
      mapsUrl: null,
    })
    expect(defaultNames()).toEqual(["Arena"])
  })

  it.each([
    undefined,
    null,
    {},
    [],
    { name: "Arena" },
    { name: "a".repeat(201), vestSet: DEFAULT_VEST_SET },
    { name: "\u200b", vestSet: DEFAULT_VEST_SET },
    {
      name: "Arena",
      vestSet: DEFAULT_VEST_SET,
      mapsUrl: "javascript:alert(1)",
    },
    { name: "Arena", vestSet: Array(5_000).fill({}) },
  ])("answers 400 to a bad body and saves nothing (%#)", async (request) => {
    const { status, body } = await send("ana", "POST", "", request)

    expect(status).toBe(400)
    expect(apiErrorSchema.parse(body)).toEqual(body)
    expect(venues.rows).toEqual([])
  })
})

describe("enough default vests (RN-014)", () => {
  const refusal = (maxTeams: number) => ({
    status: 400,
    body: {
      code: "not_enough_default_vests",
      message: "Faltam cores para o máximo de times do grupo.",
      details: {
        fields: {
          vestSet: [`Faltam cores: o grupo joga com até ${maxTeams} times.`],
        },
      },
    },
  })

  const EXTRAS = VEST_PALETTE.slice(5).map((color) => ({
    ...color,
    isDefault: false,
  }))

  it.each([[[]], [TWO_COLORS], [[...EXTRAS, ...TWO_COLORS]]])(
    "refuses to create with too few (%#)",
    async (vestSet) => {
      expect(await send("ana", "POST", "", { name: "Arena", vestSet })).toEqual(
        refusal(3)
      )
      expect(venues.rows).toEqual([])
    }
  )

  it("refuses to change the vests to too few, even with extras", async () => {
    const { id } = await register("Arena")

    expect(
      await send("ana", "PATCH", `/${id}`, {
        name: "Outra",
        vestSet: [...TWO_COLORS, ...EXTRAS],
      })
    ).toEqual(refusal(3))
    expect(venues.rows).toMatchObject([
      { name: "Arena", vestSet: DEFAULT_VEST_SET },
    ])
  })

  it("follows the maximum of the group", async () => {
    venues.maxTeams = 2
    const request = { name: "Arena", vestSet: TWO_COLORS }
    expect((await send("ana", "POST", "", request)).status).toBe(201)

    venues.maxTeams = 5
    expect(await send("ana", "POST", "", request)).toEqual(refusal(5))
  })

  it("does not check when the vests do not change", async () => {
    const { id } = await register("Arena")
    venues.maxTeams = 6

    expect(
      (await send("ana", "PATCH", `/${id}`, { name: "Outra" })).status
    ).toBe(200)
  })

  it("refuses to make default a venue that lacks colors", async () => {
    const { id } = await register("Padrão")
    const { id: other } = await register("Arena")
    venues.maxTeams = 4

    expect(await send("ana", "POST", `/${other}/default`)).toEqual(refusal(4))
    expect(defaultNames()).toEqual(["Padrão"])
    // Repeating on the one that already is changes nothing.
    expect((await send("ana", "POST", `/${id}/default`)).status).toBe(200)
  })
})

describe("PATCH venues/:id", () => {
  it("tells the open games of the venue, in the group of who wrote", async () => {
    const { id } = await register("Arena")

    await send("ana", "PATCH", `/${id}`, { name: "Arena Sul" })

    expect(told).toEqual([{ groupId: "racha", venueId: id }])
  })

  it("changes only what comes", async () => {
    const { id } = await register("Arena", { address: "Rua A" })

    const { status, body } = await send("ana", "PATCH", `/${id}`, {
      mapsUrl: "https://example.com",
      isDefault: false,
      archivedAt: "2026-12-26",
    })

    expect(status).toBe(200)
    expect(venueSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      name: "Arena",
      address: "Rua A",
      mapsUrl: "https://example.com",
      isDefault: true,
      isArchived: false,
    })
  })

  it("erases the address with an empty text", async () => {
    const { id } = await register("Arena", { address: "Rua A" })

    const { body } = await send("ana", "PATCH", `/${id}`, { address: " " })

    expect(body.address).toBeNull()
  })

  it.each([undefined, [], {}, { isDefault: true }, { name: "" }])(
    "answers 400 to %j",
    async (changes) => {
      const { id } = await register("Arena")
      const { status, body } = await send("ana", "PATCH", `/${id}`, changes)

      expect(status).toBe(400)
      expect(body.code).toBe("validation_failed")
    }
  )
})

describe("the default venue (RN-013)", () => {
  it("moves the mark, leaving a single default, and repeating is not an error", async () => {
    await register("Padrão")
    const { id } = await register("Arena")

    for (const attempt of ["first", "repeated"]) {
      const { status, body } = await send("ana", "POST", `/${id}/default`)
      expect([attempt, status]).toEqual([attempt, 200])
      expect(venueSchema.parse(body)).toEqual(body)
      expect(body.isDefault).toBe(true)
      expect(defaultNames()).toEqual(["Arena"])
    }
  })

  it("does not touch the default of another group", async () => {
    await register("Padrão")
    const { id } = await register("Arena")
    const request = { name: "De fora", vestSet: DEFAULT_VEST_SET }
    await send("ana", "POST", "", request, "other")

    await send("ana", "POST", `/${id}/default`)

    expect(defaultNames()).toEqual(["Arena", "De fora"])
  })

  it("is not an archived venue", async () => {
    await register("Padrão")
    const { id } = await register("Arena", { archivedAt: new Date() })

    expect(await send("ana", "POST", `/${id}/default`)).toEqual({
      status: 409,
      body: {
        code: "venue_archived",
        message: "Essa quadra está arquivada. Desarquive antes.",
      },
    })
    expect(defaultNames()).toEqual(["Padrão"])
  })

  it.each([
    ["POST", "/archive", 200],
    ["DELETE", "", 204],
  ])(
    "%s /:id%s is refused until another one is marked",
    async (method, suffix, accepted) => {
      const { id } = await register("Padrão")
      const { id: other } = await register("Arena")

      expect(await send("ana", method, `/${id}${suffix}`)).toEqual({
        status: 409,
        body: {
          code: "default_venue_required",
          message: "Essa é a quadra padrão. Marque outra como padrão antes.",
        },
      })
      expect(defaultNames()).toEqual(["Padrão"])

      await send("ana", "POST", `/${other}/default`)
      expect((await send("ana", method, `/${id}${suffix}`)).status).toBe(
        accepted
      )
      expect(defaultNames()).toEqual(["Arena"])
    }
  )
})

describe("archive and unarchive (UC-32 A1)", () => {
  it("change the state, and repeating is not an error", async () => {
    await register("Padrão")
    const { id } = await register("Arena")

    for (const [action, isArchived] of [
      ["archive", true],
      ["archive", true],
      ["unarchive", false],
      ["unarchive", false],
    ]) {
      const answer = await send("ana", "POST", `/${id}/${action}`)
      expect(answer).toMatchObject({ status: 200, body: { isArchived } })
      expect(venueSchema.parse(answer.body)).toEqual(answer.body)
    }
  })

  it("keeps the first date when it repeats", async () => {
    const archivedAt = new Date("2026-01-01T00:00:00Z")
    await register("Padrão")
    const { id } = await register("Arena", { archivedAt })

    await send("ana", "POST", `/${id}/archive`)

    expect(venues.rows[1]?.archivedAt).toEqual(archivedAt)
  })
})

describe("DELETE venues/:id (UC-32 E2)", () => {
  it("answers 204 and deletes", async () => {
    await register("Padrão")
    const { id } = await register("Arena")

    expect(await send("ana", "DELETE", `/${id}`)).toEqual({
      status: 204,
      body: null,
    })
    expect(venues.rows).toHaveLength(1)
  })

  it("answers 409 to a venue with sessions, which can be archived", async () => {
    await register("Padrão")
    const { id } = await register("Arena")
    venues.withSessions.add(id)

    expect(await send("ana", "DELETE", `/${id}`)).toEqual({
      status: 409,
      body: {
        code: "venue_has_sessions",
        message: "Essa quadra tem jogos no histórico. Dá para arquivar.",
      },
    })
    expect(venues.rows).toHaveLength(2)
    expect((await send("ana", "POST", `/${id}/archive`)).status).toBe(200)
  })
})
