import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { groupSummarySchema } from "./groups.ts"
import { playerSchema } from "./players.ts"

const accountGroupSchema = groupSummarySchema.pick({
  id: true,
  slug: true,
  name: true,
})

const accountGroupsSchema = z.array(accountGroupSchema).min(1)

/** What deleting the account would do now. */
export const accountDeletionSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("protected") }),
  /** The groups have other active members, and one of them has to become the owner first. */
  z.object({
    outcome: z.literal("must_transfer"),
    groups: accountGroupsSchema,
  }),
  /** Nobody else has an account in the groups, which end together with this one. */
  z.object({
    outcome: z.literal("closes_groups"),
    groups: accountGroupsSchema,
  }),
  z.object({ outcome: z.literal("free") }),
])

const accountPlayerSchema = z.object({
  group: accountGroupSchema,
  player: playerSchema.pick({
    id: true,
    name: true,
    nickname: true,
    avatarUrl: true,
  }),
})

export const accountSchema = z.object({
  id: z.string().min(1),
  email: z.email(),
  signInMethod: z.enum(["google", "email_code"]),
  players: z.array(accountPlayerSchema),
  deletion: accountDeletionSchema,
})

const CANNOT_CHECK = "Não deu para conferir a sua conta. Abre a tela de novo."

const MAX_ACCOUNT_ID = 255
const MAX_CLOSING_GROUPS = 500

/** What the screen showed: the deletion only happens if it is still so. */
export const deleteAccountRequestSchema = z.object({
  accountId: z
    .string(CANNOT_CHECK)
    .min(1, CANNOT_CHECK)
    .max(MAX_ACCOUNT_ID, CANNOT_CHECK),
  /** The groups of `closes_groups`, or none. */
  closingGroupIds: z
    .array(z.unknown(), CANNOT_CHECK)
    // Before the items, so that a huge list does not answer with an error per item.
    .max(MAX_CLOSING_GROUPS, CANNOT_CHECK)
    .pipe(z.array(z.uuid(CANNOT_CHECK).toLowerCase())),
})

export const ownerMustTransferGroupErrorSchema = apiErrorSchema.extend({
  code: z.literal("owner_must_transfer_group"),
  details: z.object({ groups: accountGroupsSchema }),
})

export type Account = z.infer<typeof accountSchema>
export type AccountDeletion = z.infer<typeof accountDeletionSchema>
export type AccountGroup = z.infer<typeof accountGroupSchema>
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>
export type AccountPlayer = z.infer<typeof accountPlayerSchema>
export type OwnerMustTransferGroupError = z.infer<
  typeof ownerMustTransferGroupErrorSchema
>
