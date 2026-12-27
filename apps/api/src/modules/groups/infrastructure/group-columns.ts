import { group } from "../../../db/schema/index.js"

/** What every reading of a group shows, besides the role of who reads. */
export const GROUP_COLUMNS = {
  id: group.id,
  slug: group.slug,
  name: group.name,
  emblemKey: group.emblemKey,
  accentColor: group.accentColor,
}
