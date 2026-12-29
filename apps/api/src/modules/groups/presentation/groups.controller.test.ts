import type { INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import {
  DEFAULT_VEST_SET,
  apiErrorSchema,
  groupDetailSchema,
  groupListSchema,
  groupSummarySchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DomainErrorFilter } from "../../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../../kernel/authenticate-request.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import {
  AUTHORIZE_GROUP_MEMBER,
  type GroupAccess,
} from "../../../kernel/group-access.js"
import { IMAGE_STORE } from "../../../kernel/image-store.js"
import { UnexpectedErrorFilter } from "../../../unexpected-error.filter.js"
import { AuthorizeGroupMember } from "../application/authorize-group-member.js"
import { CreateGroup } from "../application/create-group.js"
import { GetGroup } from "../application/get-group.js"
import { ListMyGroups } from "../application/list-my-groups.js"
import type { GroupMembershipReader } from "../application/ports/group-membership-reader.js"
import type {
  GroupRepository,
  OwnerInCreation,
} from "../application/ports/group-repository.js"
import { GroupsBusyError } from "../domain/create-group-errors.js"
import type { GroupDetail, GroupSummary, NewGroup } from "../domain/group.js"
import { GROUP_ERROR_RESPONSES } from "./group-error-responses.js"
import { GroupPresenter } from "./group-presenter.js"
import { GroupsController } from "./groups.controller.js"

const SEASON = {
  id: "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e",
  name: "2026",
  startsOn: "2026-12-26",
}

/** Keeps one owner per group and leaks extra fields, as a careless query would. */
class InMemoryGroups implements GroupRepository, GroupMembershipReader {
  private readonly saved: { ownerId: string; summary: GroupSummary }[] = []

  lastCreated: NewGroup | undefined
  isBusy = false

  async createAs<Result>(
    ownerId: string,
    work: (owner: OwnerInCreation) => Promise<Result>
  ) {
    if (this.isBusy) throw new GroupsBusyError()
    return work({
      findTakenSlugs: () => this.findTakenSlugs(),
      findOwned: (id) => this.findOwned(id),
      create: (group) => this.create(group),
      readOwnership: async () => ({
        ownedGroups: this.saved.filter((it) => it.ownerId === ownerId).length,
        maxGroupsOwned: 1,
      }),
    })
  }

  get count() {
    return this.saved.length
  }

  async findTakenSlugs() {
    return new Set(this.saved.map(({ summary }) => summary.slug))
  }

  async findOwned(id: string) {
    const found = this.saved.find(({ summary }) => summary.id === id)
    return found ? { ownerId: found.ownerId, group: found.summary } : null
  }

  async create(group: NewGroup) {
    const { name, slug, ownerId } = group
    this.lastCreated = group
    const summary = {
      id: group.id ?? `3f0c2b1e-8a4d-4c6f-9b7e-00000000000${this.saved.length}`,
      slug,
      name,
      role: "owner" as const,
      emblemKey: "emblem.webp",
      accentColor: "#2F6FD6",
      userId: ownerId,
      email: `${ownerId}@example.com`,
    }
    this.saved.push({ ownerId, summary })
    return summary
  }

  async listByMember(userId: string) {
    return this.saved
      .filter(({ ownerId }) => ownerId === userId)
      .map(({ summary }) => summary)
  }

  async findDetail({ groupId }: GroupAccess): Promise<GroupDetail> {
    const found = this.saved.find(({ summary }) => summary.id === groupId)
    if (!found) throw new Error("not saved")
    return { ...found.summary, season: SEASON }
  }

  async findActive({ slug, userId }: { slug: string; userId: string }) {
    if (slug.includes("\u0000")) throw new Error("invalid byte sequence")
    const found = this.saved.find(
      ({ ownerId, summary }) => summary.slug === slug && ownerId === userId
    )
    if (!found) return null
    const { id, role } = found.summary
    return { groupId: id, slug, memberId: "member_1", role }
  }
}

const ACCOUNT_NAMES: Record<string, string> = {
  nameless: "",
  long: "🔥".repeat(61),
}

let groups: InMemoryGroups
let enabledFlags: Record<string, string[]>
let app: INestApplication
let url: string

beforeEach(async () => {
  groups = new InMemoryGroups()
  enabledFlags = {}
  const moduleRef = await Test.createTestingModule({
    controllers: [GroupsController],
    providers: [
      {
        provide: AUTHENTICATE_REQUEST,
        useValue: {
          execute: async (headers: Headers) => {
            const id = headers.get("cookie")
            if (!id) throw new UnauthenticatedError()
            return {
              id,
              name: ACCOUNT_NAMES[id] ?? id,
              email: `${id}@example.com`,
              image: null,
            }
          },
        },
      },
      {
        provide: AUTHORIZE_GROUP_MEMBER,
        useValue: new AuthorizeGroupMember(groups),
      },
      {
        provide: CreateGroup,
        useValue: new CreateGroup(
          groups,
          () => new Date("2026-12-26T18:00:00Z")
        ),
      },
      { provide: ListMyGroups, useValue: new ListMyGroups(groups) },
      {
        provide: GetGroup,
        useValue: new GetGroup(groups, {
          listEnabled: async (groupId) => enabledFlags[groupId] ?? [],
        }),
      },
      GroupPresenter,
      {
        provide: IMAGE_STORE,
        useValue: { urlOf: (key: string) => `https://api.test/uploads/${key}` },
      },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(GROUP_ERROR_RESPONSES),
      },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

function get(path: string, account?: string) {
  return fetch(`${url}${path}`, {
    headers: account ? { cookie: account } : {},
  })
}

function postGroup(body: string, account?: string) {
  return fetch(`${url}/groups`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(account && { cookie: account }),
    },
    body,
  })
}

const createGroup = (name: string, account: string) =>
  postGroup(JSON.stringify({ name }), account)

describe("POST /groups (UC-01)", () => {
  it("answers 201 with the group and the owner role (RN-150)", async () => {
    const response = await createGroup("  Racha do Bolão ", "ana")
    const body = await response.json()

    expect(response.status).toBe(201)
    expect(groupSummarySchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: "3f0c2b1e-8a4d-4c6f-9b7e-000000000000",
      slug: "racha-do-bolao",
      name: "Racha do Bolão",
      role: "owner",
      emblemUrl: "https://api.test/uploads/emblem.webp",
      accentColor: "#2F6FD6",
    })
  })

  it.each([
    ["missing", {}],
    ["blank", { name: "   " }],
    ["not a text", { name: 10 }],
  ])("answers 400 on a name that is %s and saves nothing", async (_c, body) => {
    const response = await postGroup(JSON.stringify(body), "ana")

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      code: "validation_failed",
      message: "Confira os campos e tente de novo.",
      details: { fields: { name: ["Dá um nome para o grupo."] } },
    })
    expect(groups.count).toBe(0)
  })

  it("accepts a name of 40 characters", async () => {
    const name = "🔥".repeat(39) + "a"

    const response = await createGroup(` ${name} `, "ana")

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ name })
  })

  it.each(["a".repeat(41), "🔥".repeat(41)])(
    "answers 400 to the longer name %s and saves nothing",
    async (name) => {
      const response = await createGroup(name, "ana")

      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({
        code: "validation_failed",
        details: {
          fields: { name: ["O nome do grupo tem no máximo 40 caracteres."] },
        },
      })
      expect(groups.count).toBe(0)
    }
  )

  it("keeps malformed JSON as bad_request", async () => {
    const response = await postGroup("{", "ana")

    expect(response.status).toBe(400)
    expect(apiErrorSchema.parse(await response.json()).code).toBe("bad_request")
  })

  it("answers 401 without a session, before validating", async () => {
    const response = await postGroup("{}")

    expect(response.status).toBe(401)
    expect(apiErrorSchema.parse(await response.json()).code).toBe(
      "unauthenticated"
    )
  })
})

describe("POST /groups with control characters", () => {
  it("creates the group with a space in their place", async () => {
    const response = await createGroup("a\u0000b", "ana")

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ name: "a b", slug: "a-b" })
  })
})

describe("POST /groups with the answers (UC-01)", () => {
  const REQUEST_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4f"

  const post = async (body: unknown, account = "ana") => {
    const response = await postGroup(JSON.stringify(body), account)
    return { status: response.status, body: await response.json() }
  }

  it("creates the group with them", async () => {
    const venue = { name: "Arena", vestSet: [...DEFAULT_VEST_SET] }

    const { status } = await post({
      name: "Racha",
      goalkeeperMode: "per_team",
      fieldPlayersPerTeam: 5,
      rotationMode: "winner_stays",
      venue,
      ownerId: "bia",
      maxTeams: 6,
    })

    expect(status).toBe(201)
    expect(groups.lastCreated).toMatchObject({
      ownerId: "ana",
      ownerPlayer: { name: "ana" },
      settings: {
        goalkeeperMode: "per_team",
        fieldPlayersPerTeam: 5,
        rotationMode: "winner_stays",
        maxTeams: 3,
      },
      venue: { ...venue, isDefault: true },
    })
  })

  it("answers 409 to an account without a name and saves nothing", async () => {
    await expect(post({ name: "Racha" }, "nameless")).resolves.toEqual({
      status: 409,
      body: {
        code: "account_name_required",
        message: "Antes de continuar, diga como te chamam.",
      },
    })
    expect(groups.count).toBe(0)
  })

  it("creates for a long account name, cut in the player", async () => {
    expect((await post({ name: "Racha" }, "long")).status).toBe(201)
    expect(groups.lastCreated?.ownerPlayer.name).toBe("🔥".repeat(60))
  })

  it("answers 400 in the vests field when a team has no color", async () => {
    const vestSet = DEFAULT_VEST_SET.slice(0, 2)

    await expect(
      post({ name: "Racha", venue: { name: "Arena", vestSet } })
    ).resolves.toMatchObject({
      status: 400,
      body: {
        code: "not_enough_default_vests",
        details: { fields: { "venue.vestSet": [expect.any(String)] } },
      },
    })
    expect(groups.count).toBe(0)
  })

  it.each([
    ["venue", null],
    ["fieldPlayersPerTeam", "4"],
    ["fieldPlayersPerTeam", 4.5],
    ["fieldPlayersPerTeam", 0],
    ["goalkeeperMode", null],
    ["requestId", "x"],
  ])("answers 400 to %s as %j and saves nothing", async (field, value) => {
    await expect(
      post({ name: "Racha", [field]: value })
    ).resolves.toMatchObject({
      status: 400,
      body: {
        code: "validation_failed",
        details: { fields: { [field]: [expect.any(String)] } },
      },
    })
    expect(groups.count).toBe(0)
  })

  it("answers the same group to a repeated request", async () => {
    const first = await post({ name: "Racha", requestId: REQUEST_ID })
    const again = await post({ name: "Outro", requestId: REQUEST_ID })

    expect(first).toMatchObject({ status: 201, body: { id: REQUEST_ID } })
    expect(again).toEqual(first)
    expect(groups.count).toBe(1)
  })

  it("answers the id of the group of others like an invalid id", async () => {
    await post({ name: "Racha", requestId: REQUEST_ID }, "bia")

    const theirs = await post({ name: "Racha", requestId: REQUEST_ID })

    expect(theirs).toEqual(await post({ name: "Racha", requestId: "x" }))
    expect(groups.count).toBe(1)
  })
})

describe("POST /groups by who already owns one (RN-175)", () => {
  it("answers 409 and saves nothing", async () => {
    await createGroup("Racha", "ana")

    const response = await createGroup("Outro", "ana")
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(apiErrorSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      code: "group_limit_reached",
      message: "O 2º grupo faz parte do plano Pro, que chega em breve",
    })
    expect(groups.count).toBe(1)
  })

  it("answers 503 when the turn does not come", async () => {
    groups.isBusy = true

    const response = await createGroup("Racha", "ana")

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      code: "groups_busy",
      message: "Muita coisa mudando nos seus grupos agora. Tenta de novo.",
    })
  })
})

describe("GET /groups (RN-002)", () => {
  it("lists only the groups of the account", async () => {
    await createGroup("Racha", "ana")
    await createGroup("Fut", "bia")

    const response = await get("/groups", "ana")
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(groupListSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      groups: [
        {
          slug: "racha",
          emblemUrl: "https://api.test/uploads/emblem.webp",
          accentColor: "#2F6FD6",
        },
      ],
    })
    expect(body).toHaveProperty("groups.length", 1)
  })

  it("shows a group whose name is over the current maximum", async () => {
    const name = "a".repeat(80)
    await groups.create({ name, slug: "old", ownerId: "ana" } as NewGroup)

    const list = await get("/groups", "ana")
    const detail = await get("/groups/old", "ana")

    expect([list.status, detail.status]).toEqual([200, 200])
    expect(await list.json()).toMatchObject({ groups: [{ name }] })
    expect(await detail.json()).toMatchObject({ name })
  })

  it("answers an empty list to who has no group", async () => {
    const response = await get("/groups", "ana")

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ groups: [] })
  })

  it("answers 401 without a session", async () => {
    expect((await get("/groups")).status).toBe(401)
  })
})

describe("a group without emblem and color (RN-015)", () => {
  it("answers null in the list and in the detail", async () => {
    const saved = await groups.create({
      name: "Racha",
      slug: "racha",
      ownerId: "ana",
    } as NewGroup)
    Object.assign(saved, { emblemKey: null, accentColor: null })
    const plain = { emblemUrl: null, accentColor: null }

    const list = await get("/groups", "ana")
    const detail = await get("/groups/racha", "ana")

    expect(await list.json()).toMatchObject({ groups: [plain] })
    expect(await detail.json()).toMatchObject(plain)
  })
})

describe("GET /groups/:slug (RN-001, RN-002)", () => {
  it("answers the group, the role and the open season to a member", async () => {
    await createGroup("Racha", "ana")

    const response = await get("/groups/racha", "ana")
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(groupDetailSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      slug: "racha",
      role: "owner",
      emblemUrl: "https://api.test/uploads/emblem.webp",
      accentColor: "#2F6FD6",
      season: SEASON,
      enabledFlags: [],
    })
  })

  it("answers only the keys that are on for the group (RN-201)", async () => {
    const { id } = (await (await createGroup("Racha", "ana")).json()) as {
      id: string
    }
    await createGroup("Pelada", "bia")
    enabledFlags = { [id]: ["novo_sorteio"] }

    const racha = await (await get("/groups/racha", "ana")).json()
    const pelada = await (await get("/groups/pelada", "bia")).json()

    expect(racha).toMatchObject({ enabledFlags: ["novo_sorteio"] })
    expect(pelada).toMatchObject({ enabledFlags: [] })
  })

  it("answers the same 404 for a missing group and for a group of others", async () => {
    await createGroup("Racha", "ana")

    const ofOthers = await get("/groups/racha", "bia")
    const missing = await get("/groups/no-such-group", "bia")

    expect([ofOthers.status, missing.status]).toEqual([404, 404])
    const body = await ofOthers.text()
    expect(body).toBe(await missing.text())
    expect(apiErrorSchema.parse(JSON.parse(body)).code).toBe("not_found")
  })

  it.each(["/groups/%00", "/groups/a%00b"])(
    "answers %s like a missing group, and 401 without a session",
    async (path) => {
      const response = await get(path, "ana")
      const missing = await get("/groups/no-such-group", "ana")

      expect(response.status).toBe(404)
      expect(await response.text()).toBe(await missing.text())
      expect((await get(path)).status).toBe(401)
    }
  )

  it("answers 401 without a session, whether the group exists or not", async () => {
    await createGroup("Racha", "ana")

    expect((await get("/groups/racha")).status).toBe(401)
    expect((await get("/groups/no-such-group")).status).toBe(401)
  })
})
