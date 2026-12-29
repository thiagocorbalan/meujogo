import { accentColorFadesOn, suggestAccentColor } from "@meujogo/engines"
import { requireAdmin } from "../../../kernel/require-admin.js"
import {
  LowContrastError,
  SlugLimitReachedError,
  SlugTakenError,
} from "../domain/group-identity-errors.js"
import {
  MAX_OLD_SLUGS,
  type GroupIdentityChanges,
} from "../domain/group-identity.js"
import type { GroupSummary } from "../domain/group.js"
import type {
  EditorRef,
  GroupIdentityRepository,
  LockedGroupIdentity,
} from "./ports/group-identity-repository.js"

export class UpdateGroupIdentity {
  constructor(private readonly identities: GroupIdentityRepository) {}

  async execute(
    editor: EditorRef,
    { slug, ...changes }: GroupIdentityChanges
  ): Promise<GroupSummary> {
    if (changes.accentColor) requireContrast(changes.accentColor)
    return this.identities.edit(editor, async (identity) => {
      const role = requireAdmin(identity.editorRole)
      if (slug && slug !== identity.slug) await moveTo(slug, identity)
      return { ...(await identity.save(changes)), role }
    })
  }
}

function requireContrast(color: string): void {
  const background = accentColorFadesOn(color)
  if (background) {
    throw new LowContrastError(background, suggestAccentColor(color))
  }
}

async function moveTo(
  slug: string,
  identity: LockedGroupIdentity
): Promise<void> {
  if (!(await identity.takeSlug(slug))) throw new SlugTakenError()
  // Counted after the change, because going back to an old address frees its place.
  if ((await identity.countOldSlugs()) > MAX_OLD_SLUGS) {
    throw new SlugLimitReachedError()
  }
}
