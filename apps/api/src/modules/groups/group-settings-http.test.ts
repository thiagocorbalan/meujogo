import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import {
  DEFAULT_VEST_SET,
  VEST_PALETTE,
  groupSettingsSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import { UnauthenticatedError } from "../../kernel/domain-error.js"
import type { GroupRole } from "../../kernel/group-role.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { GROUP_MEMBERSHIP_READER } from "./application/ports/group-membership-reader.js"
import {
  GROUP_SETTINGS_REPOSITORY,
  type GroupSettingsRepository,
  type LockedGroupSettings,
} from "./application/ports/group-settings-repository.js"
import {
  DEFAULT_GROUP_SETTINGS,
  type EditableGroupSettings,
  type GroupSettings,
} from "./domain/group-settings.js"
import { SettingsBusyError } from "./domain/group-settings-errors.js"
import { GroupsModule } from "./groups.module.js"
import { GROUP_ERROR_RESPONSES } from "./presentation/group-error-responses.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const GROUP_ID = "group_1"
const OTHER_GROUP_ID = "group_2"

const HOME = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"
const ARENA = "3f0c2b1e-8a4d-4c6f-9b7e-000000000002"
const CLOSED = "3f0c2b1e-8a4d-4c6f-9b7e-000000000003"
const OUTSIDE = "3f0c2b1e-8a4d-4c6f-9b7e-000000000004"
const UNKNOWN = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

function vestSet(defaults: number) {
  return VEST_PALETTE.map((color, index) => ({
    ...color,
    isDefault: index < defaults,
  }))
}

interface VenueRow {
  groupId: string
  id: string
  isDefault: boolean
  isArchived: boolean
  vestSet: { name: string; hex: string; isDefault: boolean }[]
}

class InMemorySettings implements GroupSettingsRepository {
  rows: Record<string, GroupSettings> = {
    [GROUP_ID]: DEFAULT_GROUP_SETTINGS,
    [OTHER_GROUP_ID]: DEFAULT_GROUP_SETTINGS,
  }
  venues: VenueRow[] = []
  isBusy = false

  async find(groupId: string) {
    const defaultVenue = this.venues.find(
      (venue) => venue.groupId === groupId && venue.isDefault
    )
    return { ...this.of(groupId), defaultVenueId: defaultVenue?.id ?? null }
  }

  async change<Result>(
    groupId: string,
    work: (settings: LockedGroupSettings) => Promise<Result>
  ) {
    if (this.isBusy) throw new SettingsBusyError()
    return work({
      current: this.of(groupId),
      findDefaultVenue: async () =>
        this.venues.find(
          (venue) => venue.groupId === groupId && venue.isDefault
        ) ?? null,
      findActiveVenue: async (venueId) =>
        this.venues.find(
          (venue) =>
            venue.groupId === groupId &&
            venue.id === venueId &&
            !venue.isArchived
        ) ?? null,
      makeVenueDefault: async (venueId) => {
        this.venues = this.venues.map((venue) =>
          venue.groupId === groupId
            ? { ...venue, isDefault: venue.id === venueId }
            : venue
        )
      },
      save: async (settings: Partial<EditableGroupSettings>) => {
        const saved = { ...this.of(groupId), ...settings }
        this.rows = { ...this.rows, [groupId]: saved }
        return saved
      },
    })
  }

  private of(groupId: string): GroupSettings {
    const settings = this.rows[groupId]
    if (!settings) throw new Error("Group without settings")
    return settings
  }
}

let settings: InMemorySettings
let app: INestApplication
let url: string

beforeEach(async () => {
  settings = new InMemorySettings()
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: IMAGE_STORE, useValue: null },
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
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, GroupsModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(GROUP_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(GROUP_SETTINGS_REPOSITORY)
    .useValue(settings)
    .overrideProvider(GROUP_MEMBERSHIP_READER)
    .useValue({
      findActive: async ({ slug, userId }: Record<string, string>) => {
        const role = ROLES[userId ?? ""]
        return slug === "racha" && role
          ? { groupId: GROUP_ID, slug, memberId: "member_1", role }
          : null
      },
    })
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
  method: "GET" | "PATCH" | "PUT",
  body?: unknown,
  slug = "racha"
) {
  const response = await fetch(`${url}/groups/${slug}/settings`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, body: JSON.parse(text) }
}

function patchAll(changes: Record<string, unknown> = {}, account = "ana") {
  return send(account, "PATCH", { ...REQUEST, ...changes })
}

function addVenue(venue: Partial<VenueRow> & { id: string }) {
  settings.venues.push({
    groupId: GROUP_ID,
    isDefault: false,
    isArchived: false,
    vestSet: [...DEFAULT_VEST_SET],
    ...venue,
  })
}

function snapshot() {
  return structuredClone({ rows: settings.rows, venues: settings.venues })
}

function defaultIds() {
  return settings.venues.filter((venue) => venue.isDefault).map(({ id }) => id)
}

const REQUEST = {
  fieldPlayersPerTeam: 5,
  maxTeams: 3,
  sessionDurationMin: 90,
  matchDurationMin: 7,
  changeoverEnabled: true,
  changeoverMin: 0,
  goalkeeperMode: "none",
  rotationMode: "winner_stays",
  leftoverPolicy: "distribute",
  assistsEnabled: false,
  drawMode: "random",
  eloKFactor: 64,
  requiresApproval: true,
  defaultVenueId: null as string | null,
}

const DEFAULTS = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  initialElo: 1200,
  requiresApproval: false,
  defaultVenueId: null,
}

const INVALID_VENUE = {
  status: 400,
  body: {
    code: "invalid_default_venue",
    message: "Confira a quadra padrão e tente de novo.",
    details: {
      fields: { defaultVenueId: ["Escolha uma das quadras ativas do grupo."] },
    },
  },
}

const lacksVests = (text: string) => ({
  status: 400,
  body: {
    code: "not_enough_default_vests",
    message: "Faltam cores para o máximo de times do grupo.",
    details: { fields: { maxTeams: [text] } },
  },
})

describe("roles (RN-001, RN-002)", () => {
  it.each([
    [null, 401, 401],
    ["stranger", 404, 404],
    ["pedro", 200, 403],
    ["mila", 200, 403],
    ["ana", 200, 200],
    ["olga", 200, 200],
  ])("%s reads with %i and saves with %i", async (account, reads, saves) => {
    const before = snapshot()

    expect((await send(account, "GET")).status).toBe(reads)
    expect((await send(account, "PATCH", REQUEST)).status).toBe(saves)
    if (saves !== 200) expect(snapshot()).toEqual(before)
  })

  it("answers another group like one that does not exist", async () => {
    const before = snapshot()

    for (const [method, body] of [
      ["GET", undefined],
      ["PATCH", REQUEST],
    ] as const) {
      const ofOthers = await send("olga", method, body, "other")
      expect(ofOthers.status).toBe(404)
      expect(await send("olga", method, body, "missing")).toEqual(ofOthers)
    }
    expect(snapshot()).toEqual(before)
  })

  it("checks the role before the body", async () => {
    expect((await send("pedro", "PATCH", {})).body.code).toBe("forbidden")
  })
})

describe("GET settings (RN-010)", () => {
  it("answers the defaults of a new group, with the initial ELO", async () => {
    const { body } = await send("pedro", "GET")

    expect(groupSettingsSchema.parse(body)).toEqual(body)
    expect(body).toEqual(DEFAULTS)
  })

  it("tells the default venue", async () => {
    addVenue({ id: ARENA })
    addVenue({ id: HOME, isDefault: true })

    expect((await send("pedro", "GET")).body.defaultVenueId).toBe(HOME)
  })
})

describe("PATCH settings (UC-05)", () => {
  it("saves every parameter and answers what was saved", async () => {
    const answer = await patchAll()

    expect(answer).toEqual({
      status: 200,
      body: { ...REQUEST, initialElo: 1200 },
    })
    expect(await send("pedro", "GET")).toEqual(answer)
    expect(settings.rows[OTHER_GROUP_ID]).toEqual(DEFAULT_GROUP_SETTINGS)
  })

  it("never changes the initial ELO", async () => {
    const { status, body } = await patchAll({ initialElo: 3000 })

    expect([status, body.initialElo]).toEqual([200, 1200])
    expect(settings.rows[GROUP_ID]?.initialElo).toBe(1200)
  })

  it.each([
    ["fieldPlayersPerTeam", 2, "Entre 3 e 11."],
    ["maxTeams", 7, "Entre 2 e 6."],
    ["sessionDurationMin", 0, "Entre 20 e 300."],
    ["matchDurationMin", "10", "Entre 3 e 60."],
    ["changeoverMin", null, "Entre 0 e 10."],
    ["eloKFactor", 8.5, "Entre 8 e 64."],
    ["defaultVenueId", "1", "Escolha uma das quadras ativas do grupo."],
  ])(
    "refuses %s as %j, on the field, and saves nothing (RN-011)",
    async (field, value, message) => {
      const before = snapshot()

      expect(await patchAll({ [field]: value })).toEqual({
        status: 400,
        body: {
          code: "validation_failed",
          message: "Confira os campos e tente de novo.",
          details: { fields: { [field]: [message] } },
        },
      })
      expect(snapshot()).toEqual(before)
    }
  )

  it("does not undo what another admin saved since the screen was opened", async () => {
    addVenue({ id: HOME, isDefault: true })
    addVenue({ id: ARENA })

    const saves = [
      ["ana", { requiresApproval: true }],
      ["olga", { eloKFactor: 40 }],
      ["ana", { defaultVenueId: ARENA }],
      ["olga", { matchDurationMin: 12 }],
    ] as const
    for (const [account, changes] of saves) {
      expect((await send(account, "PATCH", changes)).status).toBe(200)
    }

    const { body } = await send("pedro", "GET")
    expect(body).toEqual({
      ...DEFAULTS,
      requiresApproval: true,
      eloKFactor: 40,
      defaultVenueId: ARENA,
      matchDurationMin: 12,
    })
  })

  it("answers everything after a change of a single field", async () => {
    addVenue({ id: HOME, isDefault: true })

    const { status, body } = await send("ana", "PATCH", { eloKFactor: 40 })

    expect(status).toBe(200)
    expect(groupSettingsSchema.parse(body)).toEqual(body)
    expect(body).toEqual({ ...DEFAULTS, eloKFactor: 40, defaultVenueId: HOME })
  })

  it("ignores an unknown field that comes with a known one", async () => {
    const { status, body } = await send("ana", "PATCH", {
      eloKFactor: 40,
      groupId: OTHER_GROUP_ID,
    })

    expect([status, body.eloKFactor]).toEqual([200, 40])
    expect(settings.rows[OTHER_GROUP_ID]).toEqual(DEFAULT_GROUP_SETTINGS)
  })

  it.each([{}, { other: 1 }, { initialElo: 3000 }])(
    "refuses a request that changes nothing: %j",
    async (body) => {
      const before = snapshot()

      expect(await send("ana", "PATCH", body)).toMatchObject({
        status: 400,
        body: { code: "validation_failed" },
      })
      expect(snapshot()).toEqual(before)
    }
  )

  it("has no way to replace everything", async () => {
    const before = snapshot()

    expect((await send("ana", "PUT", REQUEST)).status).toBe(404)
    expect(snapshot()).toEqual(before)
  })

  it.each([undefined, null, [], "x"])("refuses the body %j", async (body) => {
    const before = snapshot()

    expect((await send("ana", "PATCH", body)).status).toBe(400)
    expect(snapshot()).toEqual(before)
  })

  it("answers 503 when the turn takes too long to come", async () => {
    settings.isBusy = true

    expect(await patchAll()).toEqual({
      status: 503,
      body: {
        code: "settings_busy",
        message: "Muita coisa mudando na configuração agora. Tenta de novo.",
      },
    })
  })
})

describe("the default venue (RN-013)", () => {
  beforeEach(() => {
    addVenue({ id: HOME, isDefault: true })
    addVenue({ id: ARENA })
    addVenue({ id: CLOSED, isArchived: true })
    addVenue({ id: OUTSIDE, groupId: OTHER_GROUP_ID, isDefault: true })
  })

  it("moves the mark, leaving a single default in each group", async () => {
    const { status, body } = await patchAll({ defaultVenueId: ARENA })

    expect([status, body.defaultVenueId]).toEqual([200, ARENA])
    expect(defaultIds()).toEqual([ARENA, OUTSIDE])
  })

  it("stays when it is the same", async () => {
    expect((await patchAll({ defaultVenueId: HOME })).body.defaultVenueId).toBe(
      HOME
    )
    expect(defaultIds()).toEqual([HOME, OUTSIDE])
  })

  it.each([
    ["unknown", UNKNOWN],
    ["archived", CLOSED],
    ["of another group", OUTSIDE],
    ["none", null],
  ])(
    "answers the same refusal when it is %s, and saves nothing",
    async (_case, defaultVenueId) => {
      const before = snapshot()

      expect(await patchAll({ defaultVenueId })).toEqual(INVALID_VENUE)
      expect(snapshot()).toEqual(before)
    }
  )
})

describe("enough default vests (RN-014, UC-05 E2)", () => {
  it("refuses more teams than the default colors, and saves nothing", async () => {
    addVenue({ id: HOME, isDefault: true, vestSet: vestSet(3) })
    const before = snapshot()

    expect(await patchAll({ maxTeams: 4, defaultVenueId: HOME })).toEqual(
      lacksVests(
        "A quadra padrão tem 3 cores de colete. Para 4 times, precisa de 4."
      )
    )
    expect(snapshot()).toEqual(before)
  })

  it("checks a side that comes alone against the other one that is saved", async () => {
    addVenue({ id: HOME, isDefault: true, vestSet: vestSet(3) })
    addVenue({ id: ARENA, vestSet: vestSet(2) })
    const before = snapshot()

    expect(await send("ana", "PATCH", { maxTeams: 4 })).toEqual(
      lacksVests(
        "A quadra padrão tem 3 cores de colete. Para 4 times, precisa de 4."
      )
    )
    expect(await send("ana", "PATCH", { defaultVenueId: ARENA })).toEqual(
      lacksVests(
        "A quadra padrão tem 2 cores de colete. Para 3 times, precisa de 3."
      )
    )
    expect(snapshot()).toEqual(before)
  })

  it("accepts exactly as many teams as default colors", async () => {
    addVenue({ id: HOME, isDefault: true, vestSet: vestSet(6) })

    expect((await patchAll({ maxTeams: 6, defaultVenueId: HOME })).status).toBe(
      200
    )
  })

  it("checks the venue that becomes the default, not the old one", async () => {
    addVenue({ id: HOME, isDefault: true, vestSet: vestSet(3) })
    addVenue({ id: ARENA, vestSet: vestSet(5) })

    const { status, body } = await patchAll({
      maxTeams: 5,
      defaultVenueId: ARENA,
    })
    expect([status, body.maxTeams, body.defaultVenueId]).toEqual([
      200,
      5,
      ARENA,
    ])

    const before = snapshot()
    expect(await patchAll({ maxTeams: 5, defaultVenueId: HOME })).toEqual(
      lacksVests(
        "A quadra padrão tem 3 cores de colete. Para 5 times, precisa de 5."
      )
    )
    expect(snapshot()).toEqual(before)
  })

  it("lowers the maximum without touching the vests", async () => {
    addVenue({ id: HOME, isDefault: true, vestSet: vestSet(4) })
    const before = snapshot().venues

    expect((await patchAll({ maxTeams: 2, defaultVenueId: HOME })).status).toBe(
      200
    )
    expect(settings.venues).toEqual(before)
  })

  it("has nothing to check without a default venue", async () => {
    addVenue({ id: ARENA, vestSet: vestSet(2) })

    expect((await patchAll({ maxTeams: 6 })).status).toBe(200)
  })
})
