import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import {
  apiErrorSchema,
  groupEmblemSchema,
  groupSummarySchema,
  lowContrastErrorSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import { UnauthenticatedError } from "../../kernel/domain-error.js"
import { FEATURE_FLAGS } from "../../kernel/feature-flags.js"
import type { GroupRole } from "../../kernel/group-role.js"
import { InvalidImageError } from "../../kernel/image-errors.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { IMAGE_ERROR_RESPONSES } from "../images/presentation/image-error-responses.js"
import {
  GROUP_IDENTITY_REPOSITORY,
  type EditorRef,
  type GroupIdentityRepository,
  type LockedGroupIdentity,
} from "./application/ports/group-identity-repository.js"
import {
  GROUP_MEMBERSHIP_READER,
  type GroupMembershipReader,
} from "./application/ports/group-membership-reader.js"
import { IdentityBusyError } from "./domain/group-identity-errors.js"
import { GroupsModule } from "./groups.module.js"
import { GROUP_ERROR_RESPONSES } from "./presentation/group-error-responses.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const GROUP_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"

/** One group of the accounts above, and the slugs of the others. */
class InMemoryIdentity
  implements GroupIdentityRepository, GroupMembershipReader
{
  row = {
    name: "Racha",
    slug: "racha",
    emblemKey: null as string | null,
    accentColor: null as string | null,
  }
  oldSlugs = new Set(["racha-antigo"])
  readonly ofOthers = new Set(["fut", "fut-antigo"])
  isBusy = false

  async findActive({ slug, userId }: { slug: string; userId: string }) {
    const role = ROLES[userId]
    const isOurs = slug === this.row.slug || this.oldSlugs.has(slug)
    if (!isOurs || !role) return null
    return {
      groupId: GROUP_ID,
      slug: this.row.slug,
      memberId: `member-${userId}`,
      role,
    }
  }

  async edit<Result>(
    { memberId }: EditorRef,
    work: (identity: LockedGroupIdentity) => Promise<Result>
  ) {
    if (this.isBusy) throw new IdentityBusyError()
    const { row, oldSlugs } = this
    return work({
      editorRole: ROLES[memberId.replace("member-", "")] ?? null,
      slug: row.slug,
      takeSlug: async (slug) => {
        if (this.ofOthers.has(slug)) return false
        oldSlugs.delete(slug)
        oldSlugs.add(row.slug)
        row.slug = slug
        return true
      },
      countOldSlugs: async () => oldSlugs.size,
      save: async ({ name = row.name, accentColor = row.accentColor }) => {
        Object.assign(row, { name, accentColor })
        return { id: GROUP_ID, ...row }
      },
      replaceEmblem: async (emblemKey) => {
        const previousKey = row.emblemKey
        row.emblemKey = emblemKey
        return { previousKey }
      },
    })
  }
}

let identity: InMemoryIdentity
let images: Set<string>
let app: INestApplication
let url: string

beforeEach(async () => {
  identity = new InMemoryIdentity()
  images = new Set()
  let savedImages = 0
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: FEATURE_FLAGS, useValue: null },
    {
      provide: IMAGE_STORE,
      useValue: {
        save: async (content: Uint8Array) => {
          if (content.length === 0) throw new InvalidImageError()
          const key = `emblem-${(savedImages += 1)}.webp`
          images.add(key)
          return key
        },
        delete: async (key: string) => void images.delete(key),
        urlOf: (key: string) => `https://api.test/uploads/${key}`,
      },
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
        useFactory: () =>
          new DomainErrorFilter({
            ...GROUP_ERROR_RESPONSES,
            ...IMAGE_ERROR_RESPONSES,
          }),
      },
    ],
  })
    .overrideProvider(GROUP_IDENTITY_REPOSITORY)
    .useValue(identity)
    .overrideProvider(GROUP_MEMBERSHIP_READER)
    .useValue(identity)
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function patch(
  body: unknown,
  account: string | null = "ana",
  slug = "racha"
) {
  const response = await fetch(`${url}/groups/${slug}/identity`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(account && { cookie: account }),
    },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

async function putEmblem(
  content: Uint8Array<ArrayBuffer> | null = new Uint8Array([1]),
  account: string | null = "ana",
  slug = "racha"
) {
  const form = new FormData()
  if (content) form.append("file", new File([content], "a.png"))
  const response = await fetch(`${url}/groups/${slug}/emblem`, {
    method: "PUT",
    headers: account ? { cookie: account } : {},
    body: form,
  })
  return { status: response.status, body: await response.json() }
}

async function deleteEmblem(account: string | null = "ana", slug = "racha") {
  const response = await fetch(`${url}/groups/${slug}/emblem`, {
    method: "DELETE",
    headers: account ? { cookie: account } : {},
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

describe("roles (RN-001, RN-002)", () => {
  const routes = [
    [
      "PATCH identity",
      200,
      (account: string | null, slug?: string) =>
        patch({ name: "Outro" }, account, slug),
    ],
    [
      "PUT emblem",
      200,
      (account: string | null, slug?: string) =>
        putEmblem(undefined, account, slug),
    ],
    ["DELETE emblem", 204, deleteEmblem],
  ] as const

  it.each(routes)(
    "%s answers the admin and the owner with %i",
    async (_name, status, call) => {
      expect((await call("olga")).status).toBe(status)
      expect((await call("ana")).status).toBe(status)
    }
  )

  it.each(routes)("%s refuses everyone else", async (_name, _status, call) => {
    identity.row.emblemKey = "old.webp"
    images.add("old.webp")
    const before = structuredClone(identity.row)

    for (const slug of ["racha", "racha-antigo"]) {
      expect((await call("mila", slug)).status).toBe(403)
      expect((await call("pedro", slug)).status).toBe(403)
      expect((await call(null, slug)).status).toBe(401)
    }
    expect(identity.row).toEqual(before)
    expect([...images]).toEqual(["old.webp"])
  })

  it.each(routes)(
    "%s answers a stranger the same 404 for a current, old and missing address",
    async (_name, _status, call) => {
      const missing = await call("stranger", "no-such-group")

      expect(missing.status).toBe(404)
      expect(await call("stranger", "racha")).toEqual(missing)
      expect(await call("stranger", "racha-antigo")).toEqual(missing)
      expect(await call("ana", "fut-antigo")).toEqual(missing)
      expect(await call("ana", "a%00b")).toEqual(missing)
    }
  )
})

describe("PATCH /groups/:slug/identity (UC-31)", () => {
  it("answers the group with what changed", async () => {
    const { status, body } = await patch({
      name: "  Racha do Zé ",
      slug: "racha-do-ze",
      accentColor: "#2f6fd6",
    })

    expect(status).toBe(200)
    expect(groupSummarySchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: GROUP_ID,
      name: "Racha do Zé",
      slug: "racha-do-ze",
      role: "admin",
      emblemUrl: null,
      accentColor: "#2F6FD6",
    })
  })

  it("takes the color off", async () => {
    await patch({ accentColor: "#2F6FD6" })

    const { status, body } = await patch({ accentColor: null })

    expect(status).toBe(200)
    expect(groupSummarySchema.parse(body)).toMatchObject({ accentColor: null })
    expect(identity.row.accentColor).toBeNull()
  })

  it("accepts the old address and answers the current one", async () => {
    await patch({ slug: "racha-do-ze" })

    await expect(
      patch({ name: "Outro" }, "ana", "racha")
    ).resolves.toMatchObject({
      status: 200,
      body: { name: "Outro", slug: "racha-do-ze" },
    })
  })

  it.each(["fut", "fut-antigo"])(
    "answers 409 to the address %s of another group",
    async (slug) => {
      const { status, body } = await patch({ slug })

      expect(status).toBe(409)
      expect(apiErrorSchema.parse(body)).toEqual({
        code: "slug_taken",
        message: "Esse endereço já tem dono. Tenta outro.",
        details: {
          fields: { slug: ["Esse endereço já tem dono. Tenta outro."] },
        },
      })
    }
  )

  it("answers 409 of its own to the 51st old address", async () => {
    identity.oldSlugs = new Set(
      Array.from({ length: 50 }, (_, index) => `racha-${index}`)
    )

    const { status, body } = await patch({ slug: "racha-novo" })

    expect(status).toBe(409)
    expect(apiErrorSchema.parse(body).code).toBe("slug_limit_reached")
  })

  it.each([
    ["#FFFFFF", "light", "#8D8D8D", "claro"],
    ["#000000", "dark", "#616161", "escuro"],
  ])(
    "answers 400 to the color %s with the nearest tone",
    async (accentColor, background, suggestedColor, name) => {
      const { status, body } = await patch({ accentColor })
      const text = `Essa cor some no fundo ${name}. Que tal esta?`

      expect(status).toBe(400)
      expect(lowContrastErrorSchema.parse(body)).toEqual(body)
      expect(body).toEqual({
        code: "low_contrast",
        message: text,
        details: {
          fields: { accentColor: [text] },
          background,
          suggestedColor,
        },
      })
      expect((await patch({ accentColor: suggestedColor })).status).toBe(200)
    }
  )

  it("accepts 40 characters in the name and refuses 41 in the field", async () => {
    expect((await patch({ name: "a".repeat(40) })).status).toBe(200)

    await expect(patch({ name: "a".repeat(41) })).resolves.toMatchObject({
      status: 400,
      body: {
        code: "validation_failed",
        details: {
          fields: { name: ["O nome do grupo tem no máximo 40 caracteres."] },
        },
      },
    })
  })

  it.each([
    ["an empty body", {}, "body"],
    ["an unknown field", { role: "owner" }, "body"],
    ["a list", [], "body"],
    ["a double hyphen", { slug: "racha--2" }, "slug"],
    ["an accent", { slug: "bolão" }, "slug"],
    ["a NUL", { slug: "a\u0000b" }, "slug"],
    ["a huge slug", { slug: "a".repeat(50_000) }, "slug"],
    ["an empty color", { accentColor: "" }, "accentColor"],
  ])("answers 400 to %s", async (_case, body, field) => {
    const before = structuredClone(identity.row)

    await expect(patch(body)).resolves.toMatchObject({
      status: 400,
      body: {
        code: "validation_failed",
        details: { fields: { [field]: [expect.any(String)] } },
      },
    })
    expect(identity.row).toEqual(before)
  })

  it("answers 503 when others hold the identity for too long", async () => {
    identity.isBusy = true

    const { status, body } = await patch({ name: "Outro" })

    expect(status).toBe(503)
    expect(apiErrorSchema.parse(body).code).toBe("identity_busy")
  })
})

describe("PUT /groups/:slug/emblem (RN-183)", () => {
  it("answers the address of the emblem and deletes the previous one", async () => {
    await putEmblem()

    const { status, body } = await putEmblem()

    expect(status).toBe(200)
    expect(groupEmblemSchema.parse(body)).toEqual({
      emblemUrl: "https://api.test/uploads/emblem-2.webp",
    })
    expect([...images]).toEqual(["emblem-2.webp"])
  })

  it.each([
    ["an invalid image", new Uint8Array(), 400, "invalid_image"],
    ["no file", null, 400, "invalid_image"],
    [
      "a file over 5 MB",
      new Uint8Array(5 * 1024 * 1024 + 1),
      413,
      "image_too_large",
    ],
  ])("refuses %s", async (_case, content, status, code) => {
    await expect(putEmblem(content)).resolves.toMatchObject({
      status,
      body: { code, message: "Só imagem, até 5 MB." },
    })
    expect(identity.row.emblemKey).toBeNull()
    expect(images.size).toBe(0)
  })

  it("leaves no file when others hold the identity for too long", async () => {
    identity.isBusy = true

    expect((await putEmblem()).status).toBe(503)
    expect(images.size).toBe(0)
  })
})

describe("DELETE /groups/:slug/emblem (RN-015)", () => {
  it("answers 204 without a body, deletes the file and accepts a repetition", async () => {
    await putEmblem()

    await expect(deleteEmblem()).resolves.toEqual({ status: 204, body: null })
    expect(identity.row.emblemKey).toBeNull()
    expect(images.size).toBe(0)
    await expect(deleteEmblem()).resolves.toEqual({ status: 204, body: null })
  })

  it("works by the old address of the group", async () => {
    await putEmblem()

    expect((await deleteEmblem("ana", "racha-antigo")).status).toBe(204)
    expect(identity.row.emblemKey).toBeNull()
  })

  it("keeps the emblem when others hold the identity for too long", async () => {
    await putEmblem()
    identity.isBusy = true

    const { status, body } = await deleteEmblem()

    expect(status).toBe(503)
    expect(apiErrorSchema.parse(body).code).toBe("identity_busy")
    expect([...images]).toEqual(["emblem-1.webp"])
  })
})
