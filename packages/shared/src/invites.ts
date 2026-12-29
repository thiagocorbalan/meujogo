import { z } from "zod"
import {
  groupRulesSchema,
  markGroupRulesSeenRequestSchema,
} from "./group-rules.ts"
import { groupSummarySchema, memberStatusSchema } from "./groups.ts"
import { playerPositionSchema, playerSchema } from "./players.ts"

const CHOICE_REQUIRED = "Escolha quem é você."

/** 32 random bytes in base64url. */
export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)

export const groupInviteSchema = z.object({
  /** `null` when the group has no valid link. */
  invite: z
    .object({ token: inviteTokenSchema, expiresAt: z.iso.datetime() })
    .nullable(),
})

/** All that someone outside the group sees of it. */
export const invitedGroupSchema = groupSummarySchema.pick({
  name: true,
  emblemUrl: true,
  accentColor: true,
})

export const claimablePlayerSchema = playerSchema.pick({
  id: true,
  name: true,
  nickname: true,
  position: true,
  avatarUrl: true,
})

const rulesToAcceptSchema = groupRulesSchema.shape.rules
  .unwrap()
  .pick({ contentMd: true, version: true })

export const inviteOptionsSchema = z.discriminatedUnion("situation", [
  z.object({
    situation: z.literal("visitor"),
    group: invitedGroupSchema,
    players: z.array(claimablePlayerSchema),
    /** `null` when the group has no rules, never written or cleared. */
    rules: rulesToAcceptSchema.nullable(),
  }),
  z.object({
    situation: z.literal("member_without_player"),
    group: invitedGroupSchema,
    players: z.array(claimablePlayerSchema),
  }),
  z.object({
    situation: z.literal("member"),
    group: invitedGroupSchema,
    slug: z.string().min(1),
  }),
  z.object({
    situation: z.literal("pending"),
    group: invitedGroupSchema,
    groupId: z.uuid(),
  }),
])

export const joinGroupRequestSchema = z.object({
  choice: z.discriminatedUnion(
    "kind",
    [
      z.object({
        kind: z.literal("existing"),
        playerId: z.uuid(CHOICE_REQUIRED).toLowerCase(),
      }),
      z.object({ kind: z.literal("new"), position: playerPositionSchema }),
    ],
    CHOICE_REQUIRED
  ),
  /** Required when the group has rules and the person is not a member yet. */
  acceptedRulesVersion:
    markGroupRulesSeenRequestSchema.shape.version.optional(),
})

export const joinGroupResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("active"), slug: z.string().min(1) }),
  z.object({ status: z.literal("pending"), groupId: z.uuid() }),
])

export const myJoinRequestsSchema = z.object({
  requests: z.array(
    z.object({
      groupId: z.uuid(),
      status: memberStatusSchema.exclude(["active"]),
      group: invitedGroupSchema,
    })
  ),
})

export const groupJoinRequestsSchema = z.object({
  requests: z.array(
    z.object({
      id: z.uuid(),
      /** `null` when the account has no name to show. */
      accountName: z.string().min(1).nullable(),
      choice: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("existing"),
          player: claimablePlayerSchema,
        }),
        z.object({
          kind: z.literal("new"),
          name: z.string().min(1),
          position: playerPositionSchema,
        }),
      ]),
      requestedAt: z.iso.datetime(),
    })
  ),
})

export const joinRequestAnswerSchema = z.object({
  status: memberStatusSchema.exclude(["pending"]),
})

export type GroupInvite = z.infer<typeof groupInviteSchema>
export type InvitedGroup = z.infer<typeof invitedGroupSchema>
export type ClaimablePlayer = z.infer<typeof claimablePlayerSchema>
export type InviteOptions = z.infer<typeof inviteOptionsSchema>
export type JoinGroupRequest = z.infer<typeof joinGroupRequestSchema>
export type JoinGroupResult = z.infer<typeof joinGroupResultSchema>
export type MyJoinRequests = z.infer<typeof myJoinRequestsSchema>
export type GroupJoinRequests = z.infer<typeof groupJoinRequestsSchema>
export type JoinRequestAnswer = z.infer<typeof joinRequestAnswerSchema>
