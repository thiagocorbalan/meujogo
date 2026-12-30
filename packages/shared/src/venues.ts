import { z } from "zod"
import { nullableText, requiredText } from "./visible-text.ts"

const VENUE_NAME_REQUIRED = "Dá um nome para a quadra."
const ADDRESS_INVALID = "Escreva o endereço."
const MAPS_URL_INVALID = "Cole um link que comece com http:// ou https://."
const VEST_SET_REQUIRED = "Escolha as cores dos coletes."
const VEST_NAME_REQUIRED = "Dá um nome para a cor."
const HEX_INVALID = "Escolha uma cor válida."
const VEST_SIDE_REQUIRED = "Diga se a cor é de um time ou extra."
const HEX_REPEATED = "Essa cor já está na lista."
const VEST_NAME_REPEATED = "Já tem uma cor com esse nome."
const CHANGE_REQUIRED = "Mude pelo menos um campo."

const MAX_VENUE_NAME = 200
const MAX_ADDRESS = 500
const MAX_MAPS_URL = 2048
const MAX_VEST_NAME = 60
export const MAX_VESTS = 30

// The host stops at the first slash, and an "@" before it would mean credentials.
const PLAIN_WEB_ADDRESS = /^https?:\/\/[^\s\\/?#@]+(?:[/?#]\S*)?$/i
const INVISIBLE_CHARACTERS = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
const LONE_SURROGATES = /\p{Cs}/gu

const webUrlSchema = z.url({ protocol: /^https?$/ })

const mapsUrlSchema = nullableText(MAPS_URL_INVALID).pipe(
  z
    .string()
    .max(MAX_MAPS_URL, {
      error: "O link vai até 2.048 caracteres.",
      abort: true,
    })
    .refine(isWebAddress, MAPS_URL_INVALID)
    .nullable()
)

const addressSchema = nullableText(ADDRESS_INVALID).pipe(
  z
    .string()
    .max(MAX_ADDRESS, `O endereço vai até ${String(MAX_ADDRESS)} caracteres.`)
    .nullable()
)

export const vestSchema = z.object({
  name: z.string().min(1),
  hex: z.string().regex(/^#[0-9A-F]{6}$/),
  isDefault: z.boolean(),
})

export const vestColorInputSchema = z.object({
  name: requiredText(VEST_NAME_REQUIRED)
    .max(
      MAX_VEST_NAME,
      `O nome da cor vai até ${String(MAX_VEST_NAME)} caracteres.`
    )
    // Postgres refuses a lone surrogate inside jsonb.
    .overwrite((name) => name.replace(LONE_SURROGATES, "\ufffd")),
  hex: z
    .string(HEX_INVALID)
    .regex(/^#[0-9A-F]{6}$/i, HEX_INVALID)
    .toUpperCase(),
})

const vestInputSchema = z.object(
  {
    ...vestColorInputSchema.shape,
    isDefault: z.boolean(VEST_SIDE_REQUIRED),
  },
  HEX_INVALID
)

const vestSetInputSchema = z
  .array(z.unknown(), VEST_SET_REQUIRED)
  // Before the items, so that a huge list does not answer with an error per item.
  .max(MAX_VESTS, `São no máximo ${String(MAX_VESTS)} cores.`)
  .pipe(
    z
      .array(vestInputSchema)
      .superRefine((vests, context) => {
        rejectRepeated(
          vests.map(({ hex }) => hex),
          "hex",
          HEX_REPEATED,
          context
        )
        rejectRepeated(
          vests.map(({ name }) => comparableVestName(name)),
          "name",
          VEST_NAME_REPEATED,
          context
        )
      })
      .overwrite(defaultsFirst)
  )

export const createVenueRequestSchema = z.object({
  name: requiredText(VENUE_NAME_REQUIRED).max(
    MAX_VENUE_NAME,
    `O nome vai até ${String(MAX_VENUE_NAME)} caracteres.`
  ),
  address: addressSchema.optional(),
  mapsUrl: mapsUrlSchema.optional(),
  vestSet: vestSetInputSchema,
})

export const updateVenueRequestSchema = createVenueRequestSchema
  .partial()
  .refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    CHANGE_REQUIRED
  )

export const venueSchema = z.object({
  id: z.uuid(),
  /** `null` until the admin names the venue created by skipping the onboarding. */
  name: z.string().min(1).nullable(),
  address: z.string().min(1).nullable(),
  mapsUrl: webUrlSchema.nullable(),
  vestSet: z.array(vestSchema),
  isDefault: z.boolean(),
  isArchived: z.boolean(),
})

export const venueListSchema = z.object({ venues: z.array(venueSchema) })

export type Vest = z.infer<typeof vestSchema>
export type VestColor = Pick<Vest, "name" | "hex">
export type CreateVenueRequest = z.infer<typeof createVenueRequestSchema>
export type UpdateVenueRequest = z.infer<typeof updateVenueRequestSchema>
export type Venue = z.infer<typeof venueSchema>
export type VenueList = z.infer<typeof venueListSchema>

const YELLOW: VestColor = { name: "Amarelo", hex: "#F2C200" }
const RED: VestColor = { name: "Vermelho", hex: "#D93636" }
const BLACK: VestColor = { name: "Preto", hex: "#1C1426" }

export const VEST_PALETTE: readonly VestColor[] = [
  YELLOW,
  RED,
  BLACK,
  { name: "Azul", hex: "#2F6FD6" },
  { name: "Branco", hex: "#FFFFFF" },
  { name: "Verde", hex: "#2E9E4F" },
  { name: "Laranja", hex: "#F07A1A" },
  { name: "Rosa", hex: "#E85AA0" },
  { name: "Roxo", hex: "#7A3FC2" },
  { name: "Azul-claro", hex: "#6CC5F0" },
  { name: "Cinza", hex: "#8E8A99" },
]

export const DEFAULT_VEST_SET: readonly Vest[] = [YELLOW, RED, BLACK].map(
  (color) => ({ ...color, isDefault: true })
)

function isWebAddress(url: string): boolean {
  return PLAIN_WEB_ADDRESS.test(url) && webUrlSchema.safeParse(url).success
}

function rejectRepeated(
  values: readonly string[],
  field: "hex" | "name",
  message: string,
  context: z.RefinementCtx
): void {
  values.forEach((value, index) => {
    if (value && values.indexOf(value) < index) {
      context.addIssue({ code: "custom", path: [index, field], message })
    }
  })
}

/** Names that look the same on the screen compare as equal. */
export function comparableVestName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(INVISIBLE_CHARACTERS, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function defaultsFirst(vests: Vest[]): Vest[] {
  return [
    ...vests.filter(({ isDefault }) => isDefault),
    ...vests.filter(({ isDefault }) => !isDefault),
  ]
}
