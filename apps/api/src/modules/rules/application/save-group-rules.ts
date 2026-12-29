import { requireAdmin } from "../../../kernel/require-admin.js"
import type { GroupRulesView } from "./get-group-rules.js"
import type {
  EditorRef,
  GroupRulesRepository,
} from "./ports/group-rules-repository.js"

export class SaveGroupRules {
  constructor(
    private readonly repository: Pick<GroupRulesRepository, "edit">
  ) {}

  /** An empty text clears the rules. */
  execute(editor: EditorRef, contentMd: string): Promise<GroupRulesView> {
    return this.repository.edit(editor, async (rules) => {
      requireAdmin(rules.editorRole)
      if (contentMd === "") {
        await rules.clear()
        return { rules: null, hasUnseenVersion: false }
      }
      return { rules: await rules.save(contentMd), hasUnseenVersion: false }
    })
  }
}
