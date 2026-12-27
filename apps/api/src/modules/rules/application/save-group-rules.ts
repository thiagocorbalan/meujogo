import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { GroupRulesView } from "./get-group-rules.js"
import type {
  EditorRef,
  GroupRulesRepository,
} from "./ports/group-rules-repository.js"

export class SaveGroupRules {
  constructor(
    private readonly repository: Pick<GroupRulesRepository, "edit">
  ) {}

  execute(editor: EditorRef, contentMd: string): Promise<GroupRulesView> {
    return this.repository.edit(editor, async (rules) => {
      requireAdmin(rules.editorRole)
      return { rules: await rules.save(contentMd), hasUnseenVersion: false }
    })
  }
}

/** The guard read the role before the lock, and it may have changed since. */
function requireAdmin(role: GroupRole | null): void {
  if (!role) throw new NotFoundError()
  if (!hasMinimumRole(role, "admin")) throw new ForbiddenError()
}
