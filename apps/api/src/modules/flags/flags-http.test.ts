import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import {
  apiErrorSchema,
  featureFlagListSchema,
  featureFlagOverrideSchema,
  featureFlagSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import type { AdminAuditRecord } from "../../kernel/admin-audit.js"
import { NotFoundError } from "../../kernel/domain-error.js"
import { AUTHORIZE_SUPERADMIN } from "../../kernel/superadmin-access.js"
import type { TransactionRunner } from "../../kernel/transaction-runner.js"
import { adminProviders } from "../../testing/admin-providers.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  FLAG_REPOSITORY,
  type FlagRepository,
  type OverrideChange,
  type OverrideRef,
} from "./application/ports/flag-repository.js"
import { RemoveFlag } from "./application/remove-flag.js"
import { FlagsBusyError } from "./domain/flag-errors.js"
import type { Flag, FlagOverride, NewFlag } from "./domain/flag.js"
import { FlagsModule } from "./flags.module.js"
import { FLAG_ERROR_RESPONSES } from "./presentation/flag-error-responses.js"

const RACHA = "3f2504e0-4f89-41d3-9a0c-0305e82c3301"
const PELADA = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"
const MISSING = "00000000-0000-4000-8000-000000000000"
const GROUP_NAMES: Record<string, string> = {
  [RACHA]: "Racha",
  [PELADA]: "Pelada",
}
const NOW = new Date("2026-12-27T12:00:00Z")
const USED_BY_THE_CODE = "usada_no_codigo"

/** The flags and the lines of the log, undone together. */
let state: { flags: Flag[]; lines: AdminAuditRecord[] }

class InMemoryFlags implements FlagRepository {
  async list() {
    return state.flags
  }

  async exists(key: string) {
    return this.find(key) !== undefined
  }

  async create({ key, description }: NewFlag) {
    if (isBusy) throw new FlagsBusyError()
    if (this.find(key)) return null
    const flag: Flag = {
      key,
      description,
      enabledByDefault: false,
      createdAt: NOW,
      overrides: [],
    }
    state.flags.push(flag)
    return flag
  }

  async changeDefault(key: string, enabledByDefault: boolean) {
    const found = this.find(key)
    if (!found) return null
    const flag = this.replace({ ...found, enabledByDefault })
    return { flag, previous: found.enabledByDefault }
  }

  async remove(key: string) {
    const found = this.find(key)
    if (!found) return null
    state.flags = state.flags.filter((flag) => flag !== found)
    return { previous: found.enabledByDefault }
  }

  async setOverride(change: OverrideChange) {
    const { key, groupId, enabled, updatedBy } = change
    const flag = this.find(key)
    const name = GROUP_NAMES[groupId]
    if (!flag || !name) return null
    const group = { id: groupId, name }
    const override = { group, enabled, updatedBy, updatedAt: NOW }
    const previous = this.overrideOf(flag, groupId)?.enabled ?? null
    this.replace({
      ...flag,
      overrides: [...this.others(flag, groupId), override],
    })
    return { override, previous }
  }

  async removeOverride({ key, groupId }: OverrideRef) {
    const flag = this.find(key)
    const found = flag && this.overrideOf(flag, groupId)
    if (!found) return null
    this.replace({ ...flag, overrides: this.others(flag, groupId) })
    return { previous: found.enabled }
  }

  private find(key: string) {
    return state.flags.find((flag) => flag.key === key)
  }

  private overrideOf({ overrides }: Flag, groupId: string) {
    return overrides.find(({ group }) => group.id === groupId)
  }

  private others({ overrides }: Flag, groupId: string): FlagOverride[] {
    return overrides.filter(({ group }) => group.id !== groupId)
  }

  private replace(changed: Flag): Flag {
    state.flags = state.flags.map((flag) =>
      flag.key === changed.key ? changed : flag
    )
    return changed
  }
}

const transactions: TransactionRunner = {
  async run(work) {
    const before = structuredClone(state)
    try {
      return await work()
    } catch (error) {
      state = before
      throw error
    }
  },
}

let isSuperadmin: boolean
let hasRecentSignIn: boolean
let logFailure: Error | null
let isBusy: boolean
let app: INestApplication
let url: string

beforeEach(async () => {
  state = { flags: [], lines: [] }
  isSuperadmin = true
  hasRecentSignIn = true
  logFailure = null
  isBusy = false
  const audit = {
    async record(entry: AdminAuditRecord) {
      if (logFailure) throw logFailure
      state.lines.push(entry)
    },
  }
  const flags = new InMemoryFlags()
  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: AUTHORIZE_SUPERADMIN,
      useValue: {
        execute: async () => {
          if (!isSuperadmin) throw new NotFoundError()
          return {
            user: { id: "founder", email: "founder@example.com" },
            hasRecentSignIn,
          }
        },
      },
    },
    ...adminProviders({ audit, transactions }),
  ]

  @Global()
  @Module({
    providers: shared,
    exports: shared.map((provider) =>
      "provide" in provider ? provider.provide : provider
    ),
  })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      FlagsModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(FLAG_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(FLAG_REPOSITORY)
    .useValue(flags)
    .overrideProvider(RemoveFlag)
    .useValue(new RemoveFlag(flags, [USED_BY_THE_CODE]))
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(method: string, path = "", body?: unknown) {
  const response = await fetch(`${url}/admin/flags${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as unknown,
  }
}

const create = (key: unknown = "teste_flag", description = "Só para testar") =>
  send("POST", "", { key, description })

const refusal = async (response: ReturnType<typeof send>) => {
  const { status, body } = await response
  return [status, apiErrorSchema.parse(body).code]
}

const lineOf = (
  action: string,
  data: AdminAuditRecord["data"],
  id = "teste_flag"
) => ({
  author: { userId: "founder", ip: expect.any(String) },
  action,
  target: { type: "feature_flag", id },
  data,
})

const lastLine = () => state.lines.at(-1)

describe("POST /admin/flags (RN-202)", () => {
  it("creates the flag off, and writes its key as the target", async () => {
    const { status, body } = await send("POST", "", {
      key: "teste_flag",
      description: " Só para testar ",
      enabledByDefault: true,
    })

    expect(status).toBe(201)
    expect(featureFlagSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      key: "teste_flag",
      description: "Só para testar",
      enabledByDefault: false,
      createdAt: NOW.toISOString(),
      overrides: [],
    })
    expect(state.lines).toEqual([
      lineOf("flag.create", { previous: null, current: false }),
    ])
  })

  it("answers 409 to a key that exists, without a line", async () => {
    await create()

    expect(await create("teste_flag", "Outra")).toEqual({
      status: 409,
      body: {
        code: "flag_exists",
        message: "Já existe uma flag com essa chave.",
        details: { fields: { key: ["Já existe uma flag com essa chave."] } },
      },
    })
    expect(state.flags).toMatchObject([{ description: "Só para testar" }])
    expect(state.lines).toHaveLength(1)
  })

  it("answers 503 when the turn does not come, without a line", async () => {
    isBusy = true

    expect(await create()).toEqual({
      status: 503,
      body: {
        code: "flags_busy",
        message: "Muita coisa mudando nas flags agora. Tenta de novo.",
      },
    })
    expect(state).toEqual({ flags: [], lines: [] })
  })

  it.each([
    undefined,
    "",
    "Teste_flag",
    "teste-flag",
    "a\u0000",
    "a".repeat(61),
    "show_ads",
    "history_months",
    "max_players",
    "max_groups_owned",
  ])("answers 400 to the key %j and saves nothing (RN-203)", async (key) => {
    const { status, body } = await send("POST", "", { key, description: "x" })

    expect(status).toBe(400)
    expect(body).toMatchObject({
      code: "validation_failed",
      details: { fields: { key: [expect.any(String)] } },
    })
    expect(state).toEqual({ flags: [], lines: [] })
  })

  it.each(["", "\u200b", "a".repeat(501)])(
    "answers 400 to the description %j and saves nothing",
    async (description) => {
      expect(await create("teste_flag", description)).toMatchObject({
        status: 400,
        body: { details: { fields: { description: [expect.any(String)] } } },
      })
      expect(state).toEqual({ flags: [], lines: [] })
    }
  )
})

describe("GET /admin/flags", () => {
  it("lists the flags with the exceptions, without a line", async () => {
    await create()
    await send("PUT", `/teste_flag/groups/${RACHA}`, { enabled: true })
    state.lines = []

    const { status, body } = await send("GET")

    expect(status).toBe(200)
    expect(featureFlagListSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      flags: [
        {
          key: "teste_flag",
          enabledByDefault: false,
          overrides: [
            {
              group: { id: RACHA, name: "Racha" },
              enabled: true,
              updatedBy: "founder",
              updatedAt: NOW.toISOString(),
            },
          ],
        },
      ],
    })
    expect(JSON.stringify(body)).not.toContain("founder@example.com")
    expect(state.lines).toEqual([])
  })
})

describe("PATCH /admin/flags/:key (UC-36)", () => {
  it("changes the default, with the value before in the log", async () => {
    await create()

    const { status, body } = await send("PATCH", "/teste_flag", {
      enabledByDefault: true,
    })

    expect(status).toBe(200)
    expect(featureFlagSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ key: "teste_flag", enabledByDefault: true })
    expect(lastLine()).toEqual(
      lineOf("flag.change_default", { previous: false, current: true })
    )
  })

  it("never changes the key (RN-202)", async () => {
    await create()

    expect(
      await send("PATCH", "/teste_flag", {
        key: "outra",
        enabledByDefault: true,
      })
    ).toMatchObject({
      status: 400,
      body: { details: { fields: { key: ["A chave da flag não muda."] } } },
    })
    expect(state.flags).toMatchObject([
      { key: "teste_flag", enabledByDefault: false },
    ])
    expect(state.lines).toHaveLength(1)
  })
})

describe("/admin/flags/:key/groups/:groupId (RN-200)", () => {
  it("sets the exception, changes it and removes it", async () => {
    await create()
    const path = `/teste_flag/groups/${RACHA}`

    const set = await send("PUT", `/teste_flag/groups/${RACHA.toUpperCase()}`, {
      enabled: true,
    })

    expect(set.status).toBe(200)
    expect(featureFlagOverrideSchema.parse(set.body)).toEqual(set.body)
    expect(set.body).toEqual({
      group: { id: RACHA, name: "Racha" },
      enabled: true,
      updatedBy: "founder",
      updatedAt: NOW.toISOString(),
    })
    expect(lastLine()).toEqual(
      lineOf("flag.set_override", {
        groupId: RACHA,
        previous: null,
        current: true,
      })
    )

    await send("PUT", path, { enabled: false })
    expect(state.flags[0]?.overrides).toMatchObject([{ enabled: false }])
    expect(lastLine()?.data).toEqual({
      groupId: RACHA,
      previous: true,
      current: false,
    })

    expect(await send("DELETE", path)).toEqual({ status: 204, body: null })
    expect(state.flags[0]?.overrides).toEqual([])
    expect(lastLine()).toEqual(
      lineOf("flag.remove_override", {
        groupId: RACHA,
        previous: false,
        current: null,
      })
    )
  })
})

describe("DELETE /admin/flags/:key (RN-202)", () => {
  it("removes the flag with its exceptions", async () => {
    await create()
    await send("PUT", `/teste_flag/groups/${RACHA}`, { enabled: true })

    expect(await send("DELETE", "/teste_flag")).toEqual({
      status: 204,
      body: null,
    })
    expect(state.flags).toEqual([])
    expect(lastLine()).toEqual(
      lineOf("flag.remove", { previous: false, current: null })
    )
  })

  it("answers 409 while the code uses the flag, and 404 when it is not registered", async () => {
    expect(await refusal(send("DELETE", `/${USED_BY_THE_CODE}`))).toEqual([
      404,
      "not_found",
    ])

    await create(USED_BY_THE_CODE)

    expect(await refusal(send("DELETE", `/${USED_BY_THE_CODE}`))).toEqual([
      409,
      "flag_in_use",
    ])
    expect(state.flags).toHaveLength(1)
    expect(state.lines).toHaveLength(1)
  })
})

const WRITES = [
  ["POST", "", { key: "nova", description: "Nova" }],
  ["PATCH", "/teste_flag", { enabledByDefault: true }],
  ["DELETE", "/teste_flag", undefined],
  ["PUT", `/teste_flag/groups/${RACHA}`, { enabled: false }],
  ["DELETE", `/teste_flag/groups/${RACHA}`, undefined],
] as const

describe("every write of a flag (RN-191, RN-192)", () => {
  beforeEach(async () => {
    await create()
    await send("PUT", `/teste_flag/groups/${RACHA}`, { enabled: true })
  })

  it.each(WRITES)("%s %s writes one line", async (method, path, body) => {
    await send(method, path, body)

    expect(state.lines).toHaveLength(3)
  })

  it.each(WRITES)(
    "%s %s is undone when the log fails",
    async (method, path, body) => {
      const before = structuredClone(state)
      logFailure = new Error("refused")

      expect(await refusal(send(method, path, body))).toEqual([
        500,
        "internal_error",
      ])
      expect(state).toEqual(before)
    }
  )

  it.each(WRITES)(
    "%s %s asks for a recent login",
    async (method, path, body) => {
      const before = structuredClone(state)
      hasRecentSignIn = false

      expect(await refusal(send(method, path, body))).toEqual([
        401,
        "reauth_required",
      ])
      expect(state).toEqual(before)
    }
  )

  it.each([["GET", "", undefined] as const, ...WRITES])(
    "%s %s does not exist for who is not the superadmin",
    async (method, path, body) => {
      const before = structuredClone(state)
      isSuperadmin = false

      expect(await refusal(send(method, path, body))).toEqual([
        404,
        "not_found",
      ])
      expect(state).toEqual(before)
    }
  )

  it.each([
    ["PATCH", "/outra", { enabledByDefault: true }],
    ["PATCH", "/TESTE_FLAG", { enabledByDefault: true }],
    ["PATCH", "/teste_flag%00", { enabledByDefault: true }],
    ["PATCH", `/${"a".repeat(5000)}`, { enabledByDefault: true }],
    ["PATCH", "/show_ads", { enabledByDefault: true }],
    ["DELETE", "/outra", undefined],
    ["PUT", `/outra/groups/${RACHA}`, { enabled: true }],
    ["PUT", `/teste_flag/groups/${MISSING}`, { enabled: true }],
    ["PUT", "/teste_flag/groups/racha", { enabled: true }],
    ["DELETE", `/outra/groups/${RACHA}`, undefined],
    ["DELETE", `/teste_flag/groups/${PELADA}`, undefined],
    ["DELETE", "/teste_flag/groups/racha", undefined],
  ])("%s %.40s answers 404 and changes nothing", async (method, path, body) => {
    const before = structuredClone(state)

    expect(await refusal(send(method, path, body))).toEqual([404, "not_found"])
    expect(state).toEqual(before)
  })

  it.each([
    ["PATCH", "/teste_flag", "enabledByDefault"],
    ["PUT", `/teste_flag/groups/${RACHA}`, "enabled"],
  ])("%s %s needs a boolean", async (method, path, field) => {
    const before = structuredClone(state)

    for (const value of [undefined, null, "true", 1]) {
      expect(await send(method, path, { [field]: value })).toMatchObject({
        status: 400,
        body: { details: { fields: { [field]: [expect.any(String)] } } },
      })
    }
    expect(state).toEqual(before)
  })
})
