import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  createPlayerRequestSchema,
  createPlayersBatchRequestSchema,
  listPlayersQuerySchema,
  playerFieldPositionSchema,
  playerListSchema,
  playerPaceSchema,
  playerPhotoSchema,
  playerPositionSchema,
  playerSchema,
  playerSkillSchema,
  playerStatusSchema,
  playerTypeSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
  updateMyPlayerRequestSchema,
  updatePlayerRequestSchema,
} from "./players.ts"

const NAME_REQUIRED = "Dá um nome para o jogador."
const NAME_TOO_LONG = "O nome tem no máximo 60 caracteres."
const NICKNAME_TOO_LONG = "O apelido tem no máximo 30 caracteres."

const namesUpTo = (count: number) =>
  Array.from({ length: count }, (_, index) => `J${index}`)

const player = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  name: "Gustavo",
  nickname: "Guga",
  position: "outfield",
  type: "regular",
  status: "active",
  elo: 1200,
  avatarUrl: "https://api.meujogo.app/uploads/abc.webp",
  hasAccount: true,
  isMe: false,
}

const attributes = {
  skill: "medium",
  fieldPosition: "midfield",
  pace: "medium",
  attributesRatedAt: "2026-12-26T18:30:00.000Z",
}

const everyField = {
  name: "Gustavo",
  nickname: "Guga",
  position: "goalkeeper",
  type: "guest",
  skill: "high",
  fieldPosition: "attack",
  pace: "fast",
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

describe("player enums", () => {
  it.each([
    ["position", playerPositionSchema, ["outfield", "goalkeeper"]],
    ["type", playerTypeSchema, ["regular", "guest"]],
    ["status", playerStatusSchema, ["active", "injured", "inactive"]],
    ["skill (RN-215)", playerSkillSchema, ["low", "medium", "high"]],
    [
      "field position (RN-215)",
      playerFieldPositionSchema,
      ["defense", "midfield", "attack"],
    ],
    ["pace (RN-215)", playerPaceSchema, ["slow", "medium", "fast"]],
  ])("%s accepts its values and nothing else", (_name, schema, values) => {
    for (const value of values) expect(schema.parse(value)).toBe(value)
    expect(schema.options).toHaveLength(values.length)
    expect(issuesOf(schema, "unknown")).toEqual([
      { path: [], message: "Escolha uma das opções." },
    ])
  })
})

describe("createPlayerRequestSchema", () => {
  it("accepts only the name, without filling in the rest (RN-151)", () => {
    expect(createPlayerRequestSchema.parse({ name: "Guga" })).toEqual({
      name: "Guga",
    })
  })

  it("accepts every field", () => {
    expect(createPlayerRequestSchema.parse(everyField)).toEqual(everyField)
  })

  it("cleans the name and the nickname", () => {
    expect(
      createPlayerRequestSchema.parse({
        name: " Gus\u0000tavo ",
        nickname: "\tGu\u0000ga",
      })
    ).toEqual({ name: "Gus tavo", nickname: "Gu ga" })
  })

  it.each([undefined, null, "", "  ", "\u0000", "\u200b", 10])(
    "rejects the name %j with a single message",
    (name) => {
      expect(issuesOf(createPlayerRequestSchema, { name })).toEqual([
        { path: ["name"], message: NAME_REQUIRED },
      ])
    }
  )

  it.each([null, "", "  ", "\u0000", "\u200b"])(
    "turns the nickname %j into null",
    (nickname) => {
      expect(
        createPlayerRequestSchema.parse({ name: "Gustavo", nickname })
      ).toEqual({ name: "Gustavo", nickname: null })
    }
  )

  it("rejects a long invisible name only as missing", () => {
    expect(
      issuesOf(createPlayerRequestSchema, { name: "\u200b".repeat(500) })
    ).toEqual([{ path: ["name"], message: NAME_REQUIRED }])
  })

  it.each(["position", "type", "skill", "fieldPosition", "pace"])(
    "rejects a null or unknown %s",
    (field) => {
      for (const value of [null, "unknown"]) {
        expect(
          issuesOf(createPlayerRequestSchema, { name: "Guga", [field]: value })
        ).toEqual([{ path: [field], message: "Escolha uma das opções." }])
      }
    }
  )

  it("drops what the admin does not set", () => {
    expect(
      createPlayerRequestSchema.parse({
        name: "Guga",
        elo: 3000,
        status: "inactive",
        groupId: "other",
        userId: "user_1",
        attributesRatedAt: "2026-12-26T18:30:00.000Z",
      })
    ).toEqual({ name: "Guga" })
  })
})

describe.each([
  ["createPlayerRequestSchema", createPlayerRequestSchema, { name: "Guga" }],
  ["updatePlayerRequestSchema", updatePlayerRequestSchema, {}],
])("%s maximums (RN-151)", (_name, schema, base) => {
  it.each([
    ["name", "a".repeat(60)],
    ["name", "🔥".repeat(60)],
    ["nickname", "a".repeat(30)],
    ["nickname", "🔥".repeat(30)],
  ])("accepts the %s %s, not counting the spaces around", (field, text) => {
    expect(schema.parse({ ...base, [field]: `  ${text}  ` })).toEqual({
      ...base,
      [field]: text,
    })
  })

  it.each([
    ["name", "a".repeat(61), NAME_TOO_LONG],
    ["name", "🔥".repeat(61), NAME_TOO_LONG],
    ["name", "a".repeat(1_000_000), NAME_TOO_LONG],
    ["nickname", "a".repeat(31), NICKNAME_TOO_LONG],
    ["nickname", "🔥".repeat(31), NICKNAME_TOO_LONG],
    ["nickname", "a".repeat(1_000_000), NICKNAME_TOO_LONG],
  ])("rejects a longer %s", (field, text, message) => {
    expect(issuesOf(schema, { ...base, [field]: text })).toEqual([
      { path: [field], message },
    ])
  })

  it("clears the nickname with a long invisible text", () => {
    expect(schema.parse({ ...base, nickname: "\u200b".repeat(500) })).toEqual({
      ...base,
      nickname: null,
    })
  })
})

describe("createPlayersBatchRequestSchema", () => {
  it("cleans the names, drops blank lines and keeps order and repetition", () => {
    expect(
      createPlayersBatchRequestSchema.parse({
        names: [" Guga ", "", "Lu\u0000cão", "\u0000", "\u200b", "Guga"],
      })
    ).toEqual({ names: ["Guga", "Lu cão", "Guga"] })
  })

  it.each([
    ["missing", undefined],
    ["null", null],
    ["a text", "Guga"],
    ["empty", []],
    ["only blank lines", ["", " ", "\u0000", "\u200b"]],
  ])("rejects names that are %s, in the names field", (_case, names) => {
    expect(issuesOf(createPlayersBatchRequestSchema, { names })).toEqual([
      { path: ["names"], message: "Coloque pelo menos um nome." },
    ])
  })

  it.each([10, null])("rejects the item %j, not a text", (item) => {
    expect(
      issuesOf(createPlayersBatchRequestSchema, { names: ["Guga", item] })
    ).toEqual([{ path: ["names", 1], message: NAME_REQUIRED }])
  })

  it("accepts names of 60 characters, not counting the spaces around", () => {
    const names = ["a".repeat(60), "🔥".repeat(60)]
    expect(
      createPlayersBatchRequestSchema.parse({
        names: names.map((name) => `  ${name}  `),
      })
    ).toEqual({ names })
  })

  it("points at each longer name by its position in what was sent", () => {
    const names = ["Guga", "", "a".repeat(61), "Lucão", "🔥".repeat(61)]
    expect(issuesOf(createPlayersBatchRequestSchema, { names })).toEqual([
      { path: ["names", 2], message: NAME_TOO_LONG },
      { path: ["names", 4], message: NAME_TOO_LONG },
    ])
  })

  it("drops a long invisible line", () => {
    expect(
      createPlayersBatchRequestSchema.parse({
        names: ["Guga", "\u200b".repeat(500)],
      })
    ).toEqual({ names: ["Guga"] })
  })

  it.each([
    ["long names", "a".repeat(61)],
    ["items that are not a text", 10],
  ])("answers a huge list of %s with a single error", (_case, item) => {
    const names = Array.from({ length: 50_000 }, () => item)
    expect(issuesOf(createPlayersBatchRequestSchema, { names })).toEqual([
      { path: ["names"], message: "São no máximo 200 nomes por vez." },
    ])
  })

  it("accepts 200 names, not counting blank lines", () => {
    const names = namesUpTo(200)
    expect(
      createPlayersBatchRequestSchema.parse({ names: [...names, "", " "] })
    ).toEqual({ names })
  })

  it("rejects 201 names", () => {
    const names = namesUpTo(201)
    expect(issuesOf(createPlayersBatchRequestSchema, { names })).toEqual([
      { path: ["names"], message: "São no máximo 200 nomes por vez." },
    ])
  })
})

describe("updatePlayerRequestSchema", () => {
  it.each(Object.entries(everyField))("accepts only %s", (field, value) => {
    expect(updatePlayerRequestSchema.parse({ [field]: value })).toEqual({
      [field]: value,
    })
  })

  it("clears the nickname", () => {
    expect(updatePlayerRequestSchema.parse({ nickname: " " })).toEqual({
      nickname: null,
    })
  })

  it.each([null, "", "\u0000", "\u200b"])("rejects the name %j", (name) => {
    expect(issuesOf(updatePlayerRequestSchema, { name })).toEqual([
      { path: ["name"], message: NAME_REQUIRED },
    ])
  })

  it.each([{}, { elo: 3000 }, { status: "inactive" }, { name: undefined }])(
    "rejects %j, with no field to change",
    (body) => {
      expect(issuesOf(updatePlayerRequestSchema, body)).toEqual([
        { path: [], message: "Mude pelo menos um campo." },
      ])
    }
  )
})

describe("updateMyPlayerRequestSchema", () => {
  it("keeps only the nickname, cleaned", () => {
    expect(
      updateMyPlayerRequestSchema.parse({
        nickname: " Gu\u0000ga ",
        name: "Outro",
        skill: "high",
      })
    ).toEqual({ nickname: "Gu ga" })
  })

  it.each([null, " ", "\u200b"])("clears the nickname with %j", (nickname) => {
    expect(updateMyPlayerRequestSchema.parse({ nickname })).toEqual({
      nickname: null,
    })
  })

  it.each(["a".repeat(30), "🔥".repeat(30)])(
    "accepts the nickname %s, not counting the spaces around",
    (nickname) => {
      expect(
        updateMyPlayerRequestSchema.parse({ nickname: `  ${nickname}  ` })
      ).toEqual({ nickname })
    }
  )

  it.each(["a".repeat(31), "🔥".repeat(31)])(
    "rejects the longer nickname %s",
    (nickname) => {
      expect(issuesOf(updateMyPlayerRequestSchema, { nickname })).toEqual([
        { path: ["nickname"], message: NICKNAME_TOO_LONG },
      ])
    }
  )

  it.each([undefined, 10])("rejects the nickname %j", (nickname) => {
    expect(issuesOf(updateMyPlayerRequestSchema, { nickname })).toEqual([
      { path: ["nickname"], message: "Escreva o apelido." },
    ])
  })
})

describe("listPlayersQuerySchema", () => {
  it("accepts no filter", () => {
    expect(listPlayersQuerySchema.parse({})).toEqual({})
  })

  it("accepts a known status", () => {
    expect(listPlayersQuerySchema.parse({ status: "injured" })).toEqual({
      status: "injured",
    })
  })

  it.each(["", "banned", ["active", "injured"]].map((status) => ({ status })))(
    "rejects %j",
    (query) => {
      expect(listPlayersQuerySchema.safeParse(query).success).toBe(false)
    }
  )
})

describe("playerSchema", () => {
  it("accepts a player", () => {
    expect(playerSchema.parse(player)).toEqual(player)
  })

  it("accepts texts saved before the maximums existed", () => {
    const old = {
      ...player,
      name: "a".repeat(500),
      nickname: "b".repeat(500),
    }
    expect(playerSchema.parse(old)).toEqual(old)
  })

  it("accepts a player without nickname, photo and account", () => {
    const plain = {
      ...player,
      nickname: null,
      avatarUrl: null,
      hasAccount: false,
    }
    expect(playerSchema.parse(plain)).toEqual(plain)
  })

  it("drops the attributes and any field outside the contract (RN-216)", () => {
    expect(
      playerSchema.parse({
        ...player,
        ...attributes,
        userId: "user_1",
        groupId: "group_1",
        avatarKey: "abc.webp",
      })
    ).toEqual(player)
  })

  it.each([
    ["id that is not a uuid", { id: "1" }],
    ["empty name", { name: "" }],
    ["empty nickname", { nickname: "" }],
    ["fractional elo", { elo: 1200.5 }],
    ["relative photo address", { avatarUrl: "/uploads/abc.webp" }],
    ["missing photo", { avatarUrl: undefined }],
    ["missing hasAccount", { hasAccount: undefined }],
    ["missing isMe", { isMe: undefined }],
  ])("rejects %s", (_case, change) => {
    expect(playerSchema.safeParse({ ...player, ...change }).success).toBe(false)
  })
})

describe("playerWithAttributesSchema", () => {
  it("keeps the attributes and still drops the account", () => {
    expect(
      playerWithAttributesSchema.parse({
        ...player,
        ...attributes,
        userId: "user_1",
      })
    ).toEqual({ ...player, ...attributes })
  })

  it("accepts a player not rated yet (RN-215)", () => {
    const unrated = { ...player, ...attributes, attributesRatedAt: null }
    expect(playerWithAttributesSchema.parse(unrated)).toEqual(unrated)
  })

  it.each(Object.keys(attributes))("rejects a missing %s", (field) => {
    expect(
      playerWithAttributesSchema.safeParse({
        ...player,
        ...attributes,
        [field]: undefined,
      }).success
    ).toBe(false)
  })
})

describe("player lists", () => {
  const players = [{ ...player, ...attributes }]

  it("the basic list drops the attributes of every player (RN-216)", () => {
    expect(playerListSchema.parse({ players })).toEqual({ players: [player] })
  })

  it("the admin list keeps the attributes", () => {
    expect(playerWithAttributesListSchema.parse({ players })).toEqual({
      players,
    })
  })

  it("accepts an empty list", () => {
    expect(playerListSchema.parse({ players: [] })).toEqual({ players: [] })
  })
})

describe("playerPhotoSchema", () => {
  it("keeps only the address", () => {
    const { avatarUrl } = player
    expect(playerPhotoSchema.parse({ avatarUrl, key: "abc" })).toEqual({
      avatarUrl,
    })
  })

  it.each([null, "/uploads/abc.webp"])("rejects %j", (avatarUrl) => {
    expect(playerPhotoSchema.safeParse({ avatarUrl }).success).toBe(false)
  })
})
