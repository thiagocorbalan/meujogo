import { Global, Module } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { Test } from "@nestjs/testing"
import { apiErrorSchema, groupRulesSchema } from "@meujogo/shared"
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
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  GROUP_RULES_REPOSITORY,
  type EditorRef,
  type GroupRulesRepository,
  type MemberRef,
  type RulesInEdition,
} from "./application/ports/group-rules-repository.js"
import { writtenRules, type GroupRules } from "./domain/group-rules.js"
import { RulesBusyError } from "./domain/rules-errors.js"
import { RULES_ERROR_RESPONSES } from "./presentation/rules-error-responses.js"
import { RulesModule } from "./rules.module.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const TEXT = "# Regras\n\n<b>Pagar</b> até sexta"
const NOW = new Date("2026-12-27T12:00:00Z")

class InMemoryGroupRules implements GroupRulesRepository {
  rules = new Map<string, GroupRules & { updatedBy: string }>()
  seen = new Map<string, number>()
  removed = new Set<string>()
  roleInLock: GroupRole | null = null
  isBusy = false

  async find({ groupId, memberId }: MemberRef) {
    if (this.removed.has(memberId)) throw new NotFoundError()
    return {
      rules: writtenRules(this.rules.get(groupId)),
      seenVersion: this.seen.get(`${groupId}/${memberId}`) ?? null,
    }
  }

  async edit<Result>(
    { groupId, memberId, userId }: EditorRef,
    work: (rules: RulesInEdition) => Promise<Result>
  ) {
    if (this.isBusy) throw new RulesBusyError()
    return work({
      editorRole: this.removed.has(memberId)
        ? null
        : (this.roleInLock ?? ROLES[userId] ?? null),
      save: async (contentMd) => {
        const version = (this.rules.get(groupId)?.version ?? 0) + 1
        const saved = { contentMd, version, updatedAt: NOW, updatedBy: userId }
        this.rules.set(groupId, saved)
        this.seen.set(`${groupId}/${memberId}`, version)
        return saved
      },
      clear: async () => {
        const written = writtenRules(this.rules.get(groupId))
        if (!written) return
        const version = written.version + 1
        this.rules.set(groupId, {
          contentMd: "",
          version,
          updatedAt: NOW,
          updatedBy: userId,
        })
      },
    })
  }

  async markSeen({ groupId, memberId }: MemberRef, version: number) {
    this.seen.set(`${groupId}/${memberId}`, version)
  }
}

let repository: InMemoryGroupRules
let app: NestExpressApplication
let url: string

beforeEach(async () => {
  repository = new InMemoryGroupRules()
  const shared = [
    { provide: DATABASE, useValue: null },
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
            groupId: `id-of-${input.slug}`,
            slug: input.slug,
            memberId: `member-${input.userId}`,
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
    imports: [SharedModule, RulesModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(RULES_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(GROUP_RULES_REPOSITORY)
    .useValue(repository)
    .compile()
  app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(
  account: string | null,
  method: string,
  path = "",
  body?: unknown,
  slug = "racha"
) {
  const response = await fetch(`${url}/groups/${slug}/rules${path}`, {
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

const save = (contentMd: unknown, account = "ana", slug?: string) =>
  send(account, "PUT", "", { contentMd }, slug)

const read = (account: string, slug?: string) =>
  send(account, "GET", "", undefined, slug)

describe("roles (RN-001, RN-002)", () => {
  it.each([
    [null, 401, 401, 401],
    ["stranger", 404, 404, 404],
    ["pedro", 200, 403, 204],
    ["mila", 200, 403, 204],
    ["ana", 200, 200, 204],
    ["olga", 200, 200, 204],
  ])(
    "%s reads with %i, saves with %i and marks as seen with %i",
    async (account, reads, saves, marks) => {
      expect((await send(account, "GET")).status).toBe(reads)
      expect((await send(account, "PUT", "", { contentMd: TEXT })).status).toBe(
        saves
      )
      expect(repository.rules.size).toBe(saves === 200 ? 1 : 0)
      repository.seen.clear()
      expect(
        (await send(account, "POST", "/seen", { version: 1 })).status
      ).toBe(marks)
      expect(repository.seen.size).toBe(marks === 204 ? 1 : 0)
    }
  )

  it("keeps the rules of each group apart", async () => {
    await save(TEXT)
    await save("Outro", "ana", "other")
    await save("Outro de novo", "ana", "other")

    expect((await read("pedro")).body.rules).toMatchObject({
      contentMd: TEXT,
      version: 1,
    })
    expect((await read("pedro", "other")).body.rules).toMatchObject({
      contentMd: "Outro de novo",
      version: 2,
    })
  })

  it.each(["GET", "PUT"])(
    "answers 404 to %s when the member left meanwhile",
    async (method) => {
      repository.removed.add("member-ana")

      const { status, body } = await send(
        "ana",
        method,
        "",
        method === "PUT" ? { contentMd: TEXT } : undefined
      )

      expect(status).toBe(404)
      expect(body.code).toBe("not_found")
    }
  )
})

describe("PUT rules after the guard", () => {
  it("answers 403 to who lost the role meanwhile, and saves nothing", async () => {
    repository.roleInLock = "moderator"

    const { status, body } = await save(TEXT)

    expect(status).toBe(403)
    expect(body.code).toBe("forbidden")
    expect(repository.rules.size).toBe(0)
  })

  it("answers 503 when the turn takes too long", async () => {
    repository.isBusy = true

    expect(await save(TEXT)).toEqual({
      status: 503,
      body: {
        code: "rules_busy",
        message: "Muita coisa mudando nas regras agora. Tenta de novo.",
      },
    })
  })
})

describe("GET rules (UC-33)", () => {
  it("answers null, with nothing to see, to a group without rules", async () => {
    const answer = await read("pedro")

    expect(answer).toEqual({
      status: 200,
      body: { rules: null, hasUnseenVersion: false },
    })
    expect(groupRulesSchema.parse(answer.body)).toEqual(answer.body)
  })

  it("answers the text as it was written, and never who edited", async () => {
    await save(TEXT)

    const { body } = await read("pedro")

    expect(groupRulesSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      rules: { contentMd: TEXT, version: 1, updatedAt: NOW.toISOString() },
      hasUnseenVersion: true,
    })
  })

  it("tells the unseen version member by member (RN-017)", async () => {
    await save(TEXT)
    await send("pedro", "POST", "/seen", { version: 1 })

    expect((await read("pedro")).body.hasUnseenVersion).toBe(false)
    expect((await read("mila")).body.hasUnseenVersion).toBe(true)

    await save("Mudou")
    expect((await read("pedro")).body.hasUnseenVersion).toBe(true)
    expect((await read("ana")).body.hasUnseenVersion).toBe(false)
  })
})

describe("PUT rules (RN-016)", () => {
  it("answers the new version, already seen by who saved", async () => {
    await save(TEXT)

    const { status, body } = await save("a\r\nb\u0000", "olga")

    expect(status).toBe(200)
    expect(groupRulesSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      rules: { contentMd: "a\nb", version: 2, updatedAt: NOW.toISOString() },
      hasUnseenVersion: false,
    })
    expect(repository.rules.get("id-of-racha")?.updatedBy).toBe("olga")
  })

  it.each([
    ["emoji", "🔥".repeat(20_000)],
    ["quotes and backslashes", `"\\`.repeat(10_000)],
    ["line breaks of two characters", `a${"\r\n".repeat(19_999)}`],
  ])("accepts the largest text of %s", async (_name, text) => {
    expect((await save(text)).status).toBe(200)
  })

  it.each([
    ["a".repeat(20_001), "Passou do limite de 20 mil caracteres."],
    ["🔥".repeat(20_001), "Passou do limite de 20 mil caracteres."],
    [null, "Escreva as regras do grupo."],
    [undefined, "Escreva as regras do grupo."],
  ])("refuses a bad text in its field (%#)", async (text, message) => {
    const { status, body } = await save(text)

    expect(status).toBe(400)
    expect(apiErrorSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      code: "validation_failed",
      details: { fields: { contentMd: [message] } },
    })
    expect(repository.rules.size).toBe(0)
  })

  it("refuses a request without a body", async () => {
    expect((await send("ana", "PUT")).status).toBe(400)
  })
})

describe("PUT rules with nothing to show (RN-016)", () => {
  const NO_RULES = { rules: null, hasUnseenVersion: false }
  const stored = () => repository.rules.get("id-of-racha")

  it.each(["", " \n\u200b"])(
    "clears them, for everyone: %j",
    async (contentMd) => {
      await save(TEXT)

      const answer = await save(contentMd, "olga")

      expect(answer).toEqual({ status: 200, body: NO_RULES })
      expect(groupRulesSchema.parse(answer.body)).toEqual(answer.body)
      for (const account of ["ana", "olga", "mila", "pedro"]) {
        expect((await read(account)).body).toEqual(NO_RULES)
      }
      expect(stored()).toMatchObject({
        contentMd: "",
        version: 2,
        updatedBy: "olga",
      })
    }
  )

  it("creates nothing in a group that never wrote them", async () => {
    expect(await save("")).toEqual({ status: 200, body: NO_RULES })
    expect(repository.rules.size).toBe(0)
  })

  it("does not raise the version of rules already cleared", async () => {
    await save(TEXT)
    await save("")
    await save("")

    expect(stored()?.version).toBe(2)
  })

  it("never goes back: written, cleared and written again is version 3", async () => {
    expect((await save(TEXT)).body.rules.version).toBe(1)
    await send("pedro", "POST", "/seen", { version: 1 })
    await save("")
    expect((await save("De volta")).body.rules.version).toBe(3)

    expect((await read("pedro")).body).toMatchObject({
      rules: { contentMd: "De volta", version: 3 },
      hasUnseenVersion: true,
    })
  })

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 403],
    ["mila", 403],
  ])("is refused to %s with %i", async (account, status) => {
    await save(TEXT)

    expect((await send(account, "PUT", "", { contentMd: "" })).status).toBe(
      status
    )
    expect(stored()).toMatchObject({ contentMd: TEXT, version: 1 })
  })

  it("leaves the rules of the other groups alone", async () => {
    await save(TEXT)
    await save("Outro", "ana", "other")
    await save("", "ana", "other")

    expect((await read("pedro")).body.rules.contentMd).toBe(TEXT)
    expect((await read("pedro", "other")).body.rules).toBeNull()
  })
})

describe("POST rules/seen (RN-017)", () => {
  it.each([0, -1, 1.5, 2_147_483_648, 1e300, "1", null, undefined])(
    "refuses version %s",
    async (version) => {
      const { status, body } = await send("pedro", "POST", "/seen", { version })

      expect(status).toBe(400)
      expect(body.details.fields).toEqual({ version: ["Versão inválida."] })
      expect(repository.seen.size).toBe(0)
    }
  )
})
