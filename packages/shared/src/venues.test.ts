import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  DEFAULT_VEST_SET,
  VEST_PALETTE,
  createVenueRequestSchema,
  updateVenueRequestSchema,
  venueListSchema,
  venueSchema,
} from "./venues.ts"

const NAME_REQUIRED = "Dá um nome para a quadra."
const LINK_INVALID = "Cole um link que comece com http:// ou https://."

const yellow = { name: "Amarelo", hex: "#F2C200", isDefault: true }
const red = { name: "Vermelho", hex: "#D93636", isDefault: true }
const blue = { name: "Azul", hex: "#2F6FD6", isDefault: false }

const valid = { name: "Arena do Zé", vestSet: [yellow, red, blue] }

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

function vests(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `Cor ${String(index)}`,
    hex: `#${index.toString(16).padStart(6, "0").toUpperCase()}`,
    isDefault: true,
  }))
}

describe("createVenueRequestSchema", () => {
  it("accepts only the name and the vests", () => {
    expect(createVenueRequestSchema.parse(valid)).toEqual(valid)
  })

  it("accepts every field and cleans the texts", () => {
    expect(
      createVenueRequestSchema.parse({
        ...valid,
        name: " Arena\u0000do Zé ",
        address: "\tRua A, 10\n",
        mapsUrl: " https://maps.app.goo.gl/abc \n",
      })
    ).toEqual({
      ...valid,
      name: "Arena do Zé",
      address: "Rua A, 10",
      mapsUrl: "https://maps.app.goo.gl/abc",
    })
  })

  it.each([undefined, null, "", "  ", "\u0000", "\u200b", 10, {}])(
    "rejects the name %j with a single message",
    (name) => {
      expect(issuesOf(createVenueRequestSchema, { ...valid, name })).toEqual([
        { path: ["name"], message: NAME_REQUIRED },
      ])
    }
  )

  it.each(["address", "mapsUrl"])("turns an empty %s into null", (field) => {
    for (const value of [null, "", "  ", "\u0000", "\u200b"]) {
      expect(
        createVenueRequestSchema.parse({ ...valid, [field]: value })
      ).toEqual({ ...valid, [field]: null })
    }
  })

  it.each([
    ["name", 200, "O nome vai até 200 caracteres."],
    ["address", 500, "O endereço vai até 500 caracteres."],
  ])("limits %s to %i characters", (field, max, message) => {
    const atLimit = { ...valid, [field]: "a".repeat(max) }
    expect(createVenueRequestSchema.parse(atLimit)).toEqual(atLimit)

    for (const length of [max + 1, 90_000]) {
      expect(
        issuesOf(createVenueRequestSchema, {
          ...valid,
          [field]: "a".repeat(length),
        })
      ).toEqual([{ path: [field], message }])
    }
  })

  it.each([
    ["name", 200],
    ["address", 500],
  ])("counts an emoji as one character of %s", (field, max) => {
    const request = { ...valid, [field]: "⚽🟡".repeat(max / 2) }
    expect(createVenueRequestSchema.parse(request)).toEqual(request)
  })

  it("limits the link to 2048 characters", () => {
    const prefix = "https://maps.google.com/"
    const mapsUrl = prefix.padEnd(2048, "a")
    expect(createVenueRequestSchema.parse({ ...valid, mapsUrl })).toEqual({
      ...valid,
      mapsUrl,
    })
    expect(
      issuesOf(createVenueRequestSchema, { ...valid, mapsUrl: `${mapsUrl}a` })
    ).toEqual([
      { path: ["mapsUrl"], message: "O link vai até 2.048 caracteres." },
    ])
  })

  it("drops what the admin does not set", () => {
    expect(
      createVenueRequestSchema.parse({
        ...valid,
        id: "other",
        groupId: "other",
        isDefault: true,
        isArchived: true,
        archivedAt: "2026-12-26T18:30:00.000Z",
        lat: 1,
        lng: 1,
        vestSet: [{ ...yellow, groupId: "other" }],
      })
    ).toEqual({ ...valid, vestSet: [yellow] })
  })

  it.each([undefined, null, [], "x"])("rejects the body %j", (body) => {
    expect(createVenueRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe("map link", () => {
  it.each([
    "http://example.com",
    "HTTPS://Example.com/a?b=c#d",
    "https://www.google.com/maps/place/Arena/@-23.5,-46.6,17z",
    "https://www.google.com/maps/place/São+Paulo",
    "https://example.com:8080/x?mail=a@b.com",
  ])("accepts %s as it is", (mapsUrl) => {
    const parsed = createVenueRequestSchema.parse({ ...valid, mapsUrl })
    expect(parsed.mapsUrl).toBe(mapsUrl)
  })

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "javascript://example.com/%0aalert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "file:///etc/passwd",
    "ftp://example.com",
    "//example.com",
    "example.com",
    "https:example.com",
    "https:\\\\example.com",
    "https://",
    "https:///example.com",
    "https://user:pass@example.com",
    "https://user@example.com",
    "https://google.com@evil.com/maps",
    "https://google.com\\@evil.com",
    "https:user:pass@example.com",
    "https://exam\nple.com",
    "https://example.com/a\u0000b",
    "https://example.com/a b",
    "https://\ud800.com",
    "https://example.com:99999",
    "https://[::1",
    10,
    {},
    ["https://example.com"],
  ])("rejects %j", (mapsUrl) => {
    expect(issuesOf(createVenueRequestSchema, { ...valid, mapsUrl })).toEqual([
      { path: ["mapsUrl"], message: LINK_INVALID },
    ])
  })
})

describe("vest set (RN-014, RN-048)", () => {
  function parseVests(vestSet: unknown) {
    return createVenueRequestSchema.parse({ ...valid, vestSet }).vestSet
  }

  function vestIssues(vestSet: unknown) {
    return issuesOf(createVenueRequestSchema, { ...valid, vestSet })
  }

  it("puts the defaults first and keeps the order inside each side", () => {
    const green = { name: "Verde", hex: "#2E9E4F", isDefault: false }

    expect(parseVests([blue, red, green, yellow])).toEqual([
      red,
      yellow,
      blue,
      green,
    ])
  })

  it("stores the hex in capitals and the name clean", () => {
    expect(
      parseVests([
        { name: " Verde\u0000limão ", hex: "#abcdef", isDefault: true },
      ])
    ).toEqual([{ name: "Verde limão", hex: "#ABCDEF", isDefault: true }])
  })

  it("replaces a broken surrogate, which jsonb refuses", () => {
    expect(parseVests([{ ...yellow, name: "Cor \ud800" }])).toEqual([
      { ...yellow, name: "Cor \ufffd" },
    ])
    expect(parseVests([{ ...yellow, name: "Cor ⚽🟡" }])[0]?.name).toBe(
      "Cor ⚽🟡"
    )
  })

  it.each([
    "",
    "F2C200",
    "#F2C",
    "#F2C2000",
    "#F2C20G",
    "#F2C200FF",
    "#F2C200\n",
    " #F2C200",
    "#F2C200\u0000",
    "#F2C200;}",
    "yellow",
    null,
    undefined,
    0xf2c200,
  ])("rejects the hex %j", (hex) => {
    expect(vestIssues([{ ...yellow, hex }])).toEqual([
      { path: ["vestSet", 0, "hex"], message: "Escolha uma cor válida." },
    ])
  })

  it.each(["", " ", "\u0000", "\u200b", null, undefined, 1])(
    "rejects the color name %j",
    (name) => {
      expect(vestIssues([yellow, { ...red, name }])).toEqual([
        { path: ["vestSet", 1, "name"], message: "Dá um nome para a cor." },
      ])
    }
  )

  it("limits the color name to 60 characters", () => {
    const name = "a".repeat(60)
    expect(parseVests([{ ...yellow, name }])[0]?.name).toBe(name)
    expect(vestIssues([{ ...yellow, name: `${name}a` }])).toEqual([
      {
        path: ["vestSet", 0, "name"],
        message: "O nome da cor vai até 60 caracteres.",
      },
    ])
  })

  it.each([undefined, null, "true", 1])("rejects isDefault %j", (isDefault) => {
    expect(vestIssues([{ ...yellow, isDefault }])).toEqual([
      {
        path: ["vestSet", 0, "isDefault"],
        message: "Diga se a cor é de um time ou extra.",
      },
    ])
  })

  it.each([undefined, null, "x", {}])("rejects the vest set %j", (vestSet) => {
    expect(vestIssues(vestSet)).toEqual([
      { path: ["vestSet"], message: "Escolha as cores dos coletes." },
    ])
  })

  it.each([null, "x", 1, []])("rejects the vest %j", (vest) => {
    const issues = vestIssues([yellow, vest]) ?? []
    expect(issues.length).toBeGreaterThan(0)
    for (const { path, message } of issues) {
      expect(path.slice(0, 2)).toEqual(["vestSet", 1])
      expect(message).not.toMatch(/invalid|expected/i)
    }
  })

  it("leaves the empty set to the rule of the group", () => {
    expect(parseVests([])).toEqual([])
  })

  it("limits the set to 30 colors, with a single message for a huge list", () => {
    expect(parseVests(vests(30))).toHaveLength(30)
    for (const vestSet of [vests(31), Array(40_000).fill(null)]) {
      expect(vestIssues(vestSet)).toEqual([
        { path: ["vestSet"], message: "São no máximo 30 cores." },
      ])
    }
  })

  it("rejects a repeated hex, whatever the case", () => {
    expect(
      vestIssues([yellow, { name: "Ouro", hex: "#f2c200", isDefault: false }])
    ).toEqual([
      { path: ["vestSet", 1, "hex"], message: "Essa cor já está na lista." },
    ])
  })

  it.each([
    ["Azul", "AZUL"],
    ["Azul", " azul "],
    ["Azul", "Azul\u200b"],
    ["Azul claro", "Azul  claro"],
    ["Limão", "Lima\u0303o"],
  ])("rejects %j and %j as the same name", (first, second) => {
    expect(
      vestIssues([
        { ...yellow, name: first },
        { ...red, name: second },
      ])
    ).toEqual([
      {
        path: ["vestSet", 1, "name"],
        message: "Já tem uma cor com esse nome.",
      },
    ])
  })
})

describe("updateVenueRequestSchema", () => {
  it.each([
    { name: "Outra" },
    { address: null },
    { mapsUrl: "https://example.com" },
    { vestSet: [yellow] },
  ])("accepts only %j", (changes) => {
    expect(updateVenueRequestSchema.parse(changes)).toEqual(changes)
  })

  it.each([{}, { isDefault: true }, { unknown: 1 }, { name: undefined }])(
    "rejects %j, which changes nothing",
    (changes) => {
      expect(issuesOf(updateVenueRequestSchema, changes)).toEqual([
        { path: [], message: "Mude pelo menos um campo." },
      ])
    }
  )

  it.each([null, "", " "])("does not erase the name with %j", (name) => {
    expect(issuesOf(updateVenueRequestSchema, { name })).toEqual([
      { path: ["name"], message: NAME_REQUIRED },
    ])
  })

  it("follows the rules of the vest set and of the link", () => {
    expect(
      issuesOf(updateVenueRequestSchema, {
        mapsUrl: "javascript:alert(1)",
        vestSet: [yellow, yellow],
      })?.map(({ path }) => path.join("."))
    ).toEqual(["mapsUrl", "vestSet.1.hex", "vestSet.1.name"])
  })
})

describe("venueSchema", () => {
  const venue = {
    id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
    name: "Arena do Zé",
    address: "Rua A, 10",
    mapsUrl: "https://maps.app.goo.gl/abc",
    vestSet: [yellow, red, blue],
    isDefault: true,
    isArchived: false,
  }

  it("accepts a venue, also the one without name, address and link", () => {
    const unnamed = { ...venue, name: null, address: null, mapsUrl: null }

    expect(venueListSchema.parse({ venues: [venue, unnamed] })).toEqual({
      venues: [venue, unnamed],
    })
  })

  it("drops what does not leave the API", () => {
    expect(
      venueSchema.parse({
        ...venue,
        groupId: "g",
        lat: 1,
        lng: 2,
        archivedAt: null,
      })
    ).toEqual(venue)
  })
})

describe("palette (F5)", () => {
  it("starts a venue with yellow, red and black, one per team", () => {
    expect(DEFAULT_VEST_SET).toEqual([
      { name: "Amarelo", hex: "#F2C200", isDefault: true },
      { name: "Vermelho", hex: "#D93636", isDefault: true },
      { name: "Preto", hex: "#1C1426", isDefault: true },
    ])
    expect(parseAsVestSet(DEFAULT_VEST_SET)).toEqual(DEFAULT_VEST_SET)
  })

  it("offers the eleven colors, all fit for the same venue", () => {
    expect(VEST_PALETTE.map(({ name }) => name)).toEqual([
      "Amarelo",
      "Vermelho",
      "Preto",
      "Azul",
      "Branco",
      "Verde",
      "Laranja",
      "Rosa",
      "Roxo",
      "Azul-claro",
      "Cinza",
    ])
    const everyColor = VEST_PALETTE.map((color) => ({
      ...color,
      isDefault: true,
    }))
    expect(parseAsVestSet(everyColor)).toEqual(everyColor)
  })

  function parseAsVestSet(vestSet: unknown) {
    return createVenueRequestSchema.parse({ ...valid, vestSet }).vestSet
  }
})
