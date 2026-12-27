import { z } from "zod"
import { updateGroupSettingsRequestSchema } from "./group-settings.ts"
import { MAX_GROUP_NAME } from "./groups.ts"
import { createVenueRequestSchema } from "./venues.ts"
import { limitedRequiredText } from "./visible-text.ts"

const GROUP_NAME_REQUIRED = "Dá um nome para o grupo."
const GROUP_NAME_TOO_LONG = `O nome do grupo tem no máximo ${String(MAX_GROUP_NAME)} caracteres.`
const VENUE_INVALID = "Confira os dados da quadra."

export const INVALID_REQUEST_ID = "Não deu para criar o grupo. Comece de novo."

const { goalkeeperMode, fieldPlayersPerTeam, rotationMode } =
  updateGroupSettingsRequestSchema.shape

export const createGroupRequestSchema = z.object({
  name: limitedRequiredText(MAX_GROUP_NAME, {
    invalid: GROUP_NAME_REQUIRED,
    tooLong: GROUP_NAME_TOO_LONG,
  }),
  goalkeeperMode: goalkeeperMode.optional(),
  fieldPlayersPerTeam: fieldPlayersPerTeam.optional(),
  rotationMode: rotationMode.optional(),
  venue: z.object(createVenueRequestSchema.shape, VENUE_INVALID).optional(),
  /** Becomes the id of the group, so that sending it again creates no other. */
  requestId: z.uuid(INVALID_REQUEST_ID).optional(),
})

export type CreateGroupRequest = z.infer<typeof createGroupRequestSchema>
