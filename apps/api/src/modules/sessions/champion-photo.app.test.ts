import type { INestApplication } from "@nestjs/common"
import { championPhotoSchema } from "@meujogo/shared"
import { Test } from "@nestjs/testing"
import { mkdir, readdir, rm, utimes, writeFile } from "node:fs/promises"
import type { AddressInfo } from "node:net"
import path from "node:path"
import sharp from "sharp"
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { AppModule } from "../../app.module.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../kernel/group-role.js"
import { LIVE_UPDATES } from "../../kernel/live-updates.js"
import {
  CHAMPION_PHOTO_KEYS,
  CHAMPION_PHOTO_READER,
  CHAMPION_PHOTO_WRITER,
} from "./application/ports/champion-photo-store.js"
import { SESSION_FINDER } from "./application/ports/session-finder.js"
import { SESSION_LOCK } from "./application/ports/session-lock.js"
import type { SessionRef } from "./application/session-ref.js"
import type { Session } from "./domain/session.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"

// The module validates the environment while it is being imported.
const uploads = await vi.hoisted(async () => {
  const { mkdtemp } = await import("node:fs/promises")
  const { tmpdir } = await import("node:os")
  const folder = await mkdtemp(`${tmpdir()}/champion-photo-`)
  const env = {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
    BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
    BETTER_AUTH_URL: "http://localhost:5000",
    WEB_ORIGIN: "http://localhost:8080",
    UPLOADS_DIR: folder,
    PRIVATE_UPLOADS_DIR: "",
  }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  return folder
})

const SESSION_ID = "0199a0a0-0000-7000-8000-000000000001"
const OTHER_SESSION_ID = "0199a0a0-0000-7000-8000-000000000002"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

/** One closed session, of the group "racha". */
const store = {
  key: null as string | null,
  status: "closed" as Session["status"],
  published: 0,
  run: <Result>(work: () => Promise<Result>) => work(),
  find: async ({ groupId, sessionId }: SessionRef) =>
    groupId === "racha" && sessionId === SESSION_ID
      ? ({ id: SESSION_ID, status: store.status } as Session)
      : null,
  lock: (ref: SessionRef) => store.find(ref),
  findPhotoKey: async (ref: SessionRef) =>
    (await store.find(ref)) ? store.key : null,
  savePhotoKey: async (_ref: SessionRef, key: string | null) => {
    store.key = key
  },
  listKeysInUse: async () => (store.key ? [store.key] : []),
  findKeyOf: async () => store.key,
  publish: () => {
    store.published += 1
  },
}

const LOST = `${SESSION_ID}.${"a".repeat(32)}.webp`

/** The same lost key in both folders, and a file that is no image. */
async function leaveOldFiles() {
  const folder = path.join(uploads, "private")
  await mkdir(folder)
  for (const file of [
    path.join(uploads, LOST),
    path.join(folder, LOST),
    path.join(folder, "notes.txt"),
  ]) {
    await writeFile(file, "")
    await utimes(file, new Date(0), new Date(0))
  }
}

let app: INestApplication
let url: string

beforeAll(async () => {
  await leaveOldFiles()
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AUTHENTICATE_REQUEST)
    .useValue({
      execute: async (headers: Headers) => {
        const id = headers.get("cookie")
        if (!id) throw new UnauthenticatedError()
        return { id, name: null, email: `${id}@example.com`, image: null }
      },
    })
    .overrideProvider(AUTHORIZE_GROUP_MEMBER)
    .useValue({
      execute: async (input: {
        slug: string
        userId: string
        minimumRole: GroupRole
      }) => {
        // `rival` is an owner too, of the other group.
        const role =
          input.slug === "racha"
            ? ROLES[input.userId]
            : input.userId === "rival" && "owner"
        if (!role) throw new NotFoundError()
        if (!hasMinimumRole(role, input.minimumRole)) throw new ForbiddenError()
        return { groupId: input.slug, slug: input.slug, memberId: "m", role }
      },
    })
  for (const port of [
    SESSION_FINDER,
    SESSION_LOCK,
    CHAMPION_PHOTO_KEYS,
    CHAMPION_PHOTO_READER,
    CHAMPION_PHOTO_WRITER,
    SessionTransactionRunner,
    LIVE_UPDATES,
  ]) {
    builder.overrideProvider(port).useValue(store)
  }
  app = (await builder.compile()).createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

it("sweeps the lost photos when the API starts, and never a public image", async () => {
  await vi.waitFor(async () =>
    expect(await savedFiles()).toEqual(["notes.txt"])
  )

  expect(await readdir(uploads)).toContain(LOST)
})

afterEach(async () => {
  await rm(path.join(uploads, "private"), { recursive: true, force: true })
  Object.assign(store, { key: null, status: "closed", published: 0 })
})

afterAll(async () => {
  await app?.close()
  await rm(uploads, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

interface Where {
  readonly slug?: string
  readonly sessionId?: string
}

const pathOf = ({ slug = "racha", sessionId = SESSION_ID }: Where = {}) =>
  `${url}/groups/${slug}/sessions/${sessionId}/champion-photo`

const get = (account: string | null, where?: Where) =>
  fetch(pathOf(where), { headers: { ...(account && { cookie: account }) } })

const remove = (account: string | null, where?: Where) =>
  fetch(pathOf(where), {
    method: "DELETE",
    headers: { ...(account && { cookie: account }) },
  })

/** The declared type is always of a JPEG. */
function put(account: string | null, content: Uint8Array, where?: Where) {
  const body = new FormData()
  const type = "image/jpeg"
  body.set("file", new File([Uint8Array.from(content)], "photo.jpg", { type }))
  return fetch(pathOf(where), {
    method: "PUT",
    headers: { ...(account && { cookie: account }) },
    body,
  })
}

const picture = (width = 60, height = 40) =>
  sharp({
    create: { width, height, channels: 3, background: "#2E0B57" },
  }).jpeg()

const photo = () => picture().toBuffer()
const savedFiles = async () =>
  (await readdir(path.join(uploads, "private")).catch(() => [])).sort()

function expectPrivate({ headers }: Response) {
  expect(headers.get("cache-control")).toBe("private, no-store")
  expect(headers.get("x-content-type-options")).toBe("nosniff")
  expect(headers.get("referrer-policy")).toBe("no-referrer")
  expect(headers.get("cross-origin-resource-policy")).toBe("same-site")
}

describe("the photo of the champion (RN-242)", () => {
  it("is sent by the admin and read by any member, whole and as a webp", async () => {
    const response = await put("ana", await picture(3200, 1600).toBuffer())

    expect(response.status).toBe(200)
    expectPrivate(response)
    const body = championPhotoSchema.parse(await response.json())
    const address = new URL(body.championPhotoUrl)
    expect(address.origin).toBe("http://localhost:5000")
    expect(`${url}${address.pathname}`).toBe(pathOf())
    expect(body.championPhotoUrl).not.toContain(
      String(store.key).replace(".webp", "")
    )
    const read = await fetch(`${url}${address.pathname}${address.search}`, {
      headers: { cookie: "pedro" },
    })
    expect(read.status).toBe(200)
    expectPrivate(read)
    expect(read.headers.get("content-type")).toBe("image/webp")
    const image = await sharp(await read.arrayBuffer()).metadata()
    expect(image).toMatchObject({ format: "webp", width: 1600, height: 800 })
  })

  it("loses the location that the phone recorded (RN-183)", async () => {
    const located = await picture()
      .withExif({
        IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" },
      })
      .toBuffer()
    expect((await sharp(located).metadata()).exif).toBeDefined()

    await put("ana", located)

    const read = await (await get("pedro")).arrayBuffer()
    expect((await sharp(read).metadata()).exif).toBeUndefined()
  })

  it("never opens by the public address of the other images", async () => {
    await put("ana", await photo())
    expect(await savedFiles()).toEqual([store.key])

    for (const key of [
      String(store.key),
      `private/${String(store.key)}`,
      `private%2F${String(store.key)}`,
      `.%2Fprivate%2F${String(store.key)}`,
      `..%2F${path.basename(uploads)}%2Fprivate%2F${String(store.key)}`,
    ]) {
      const response = await fetch(`${url}/uploads/${key}`, {
        headers: { cookie: "olga" },
      })
      expect(response.status).toBe(404)
    }
  })

  it("keeps only the last file after a change, and none after the delete", async () => {
    const first = await (await put("ana", await photo())).json()
    const firstKey = store.key
    const second = await (await put("olga", await photo())).json()

    expect(second).not.toEqual(first)
    expect(store.key).not.toBe(firstKey)
    expect(await savedFiles()).toEqual([store.key])

    const deleted = await remove("ana")
    expect([deleted.status, await deleted.text()]).toEqual([204, ""])
    expectPrivate(deleted)
    expect(await savedFiles()).toEqual([])
    expect((await get("pedro")).status).toBe(404)
    expect(store.published).toBe(3)
    const again = await remove("ana")
    expect([again.status, await again.text()]).toEqual([204, ""])
    expect(store.published).toBe(3)
  })
})

describe("who uses the photo of the champion (RN-001, RN-002)", () => {
  it.each([
    [null, 401, 401, 401],
    ["stranger", 404, 404, 404],
    ["pedro", 200, 403, 403],
    ["mila", 200, 403, 403],
    ["ana", 200, 200, 204],
    ["olga", 200, 200, 204],
  ])(
    "%s reads with %i, sends with %i and deletes with %i",
    async (account, reads, sends, deletes) => {
      await put("ana", await photo())

      const answers = [
        await get(account),
        await put(account, await photo()),
        await remove(account),
      ]

      expect(answers.map(({ status }) => status)).toEqual([
        ...[reads, sends, deletes],
      ])
      answers.forEach(expectPrivate)
    }
  )

  it.each([
    ["rival", { slug: "other" }],
    ["olga", { slug: "other" }],
    ["olga", { sessionId: OTHER_SESSION_ID }],
    ["olga", { sessionId: "1" }],
  ])("answers 404 to %s in %j, and keeps the photo", async (account, where) => {
    await put("ana", await photo())
    const { key } = store

    const answers = [
      await get(account, where),
      await put(account, await photo(), where),
      await remove(account, where),
    ]

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404])
    answers.forEach(expectPrivate)
    expect(store.key).toBe(key)
    expect(await savedFiles()).toEqual([key])
  })
})

describe("what the photo of the champion refuses", () => {
  it.each([
    ["a PDF", Buffer.from("%PDF-1.7\n"), 400, "invalid_image"],
    [
      "an SVG",
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"/>`),
      400,
      "invalid_image",
    ],
    ["nothing", Buffer.alloc(0), 400, "invalid_image"],
    [
      "more than 5 MB",
      Buffer.alloc(5 * 1024 * 1024 + 1),
      413,
      "image_too_large",
    ],
  ])("%s, whatever the declared type", async (_case, content, status, code) => {
    const response = await put("ana", content)

    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({
      ...{ code, message: "Só imagem, até 5 MB." },
    })
    expectPrivate(response)
    expect(await savedFiles()).toEqual([])
    expect(store.published).toBe(0)
  })

  it("a request without a file", async () => {
    const response = await fetch(pathOf(), {
      ...{ method: "PUT", headers: { cookie: "ana" } },
    })

    expect(response.status).toBe(400)
  })

  it("a session that is not closed", async () => {
    store.status = "in_progress"

    for (const response of [
      await put("ana", await photo()),
      await remove("ana"),
    ]) {
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({
        code: "session_not_closed",
      })
      expectPrivate(response)
    }
    expect(await savedFiles()).toEqual([])
  })
})
