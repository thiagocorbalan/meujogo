import { z } from "zod"
import { groupRoleSchema } from "./groups.ts"

const MEMBER_REQUIRED = "Escolha um membro."

/** The owner only changes through the transfer. */
export const assignableRoleSchema = groupRoleSchema.exclude(
  ["owner"],
  "Escolha uma das opções."
)

export const updateMemberRequestSchema = z.object({
  role: assignableRoleSchema,
})

export const transferOwnershipRequestSchema = z.object({
  // A malformed id is a member that does not exist, not an invalid field.
  memberId: z.string(MEMBER_REQUIRED).min(1, MEMBER_REQUIRED),
})

export const memberSchema = z.object({
  id: z.uuid(),
  /** `null` when the account has no name to show. */
  name: z.string().min(1).nullable(),
  role: groupRoleSchema,
  player: z
    .object({
      id: z.uuid(),
      name: z.string().min(1),
      nickname: z.string().min(1).nullable(),
      avatarUrl: z.url().nullable(),
    })
    .nullable(),
})

export const memberListSchema = z.object({ members: z.array(memberSchema) })

export type AssignableRole = z.infer<typeof assignableRoleSchema>
export type UpdateMemberRequest = z.infer<typeof updateMemberRequestSchema>
export type TransferOwnershipRequest = z.infer<
  typeof transferOwnershipRequestSchema
>
export type Member = z.infer<typeof memberSchema>
export type MemberList = z.infer<typeof memberListSchema>
