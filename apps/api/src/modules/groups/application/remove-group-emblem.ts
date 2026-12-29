import type { ImageStore } from "../../../kernel/image-store.js"
import { requireAdmin } from "../../../kernel/require-admin.js"
import type {
  EditorRef,
  GroupIdentityRepository,
} from "./ports/group-identity-repository.js"

export class RemoveGroupEmblem {
  constructor(
    private readonly identities: GroupIdentityRepository,
    private readonly images: ImageStore
  ) {}

  async execute(editor: EditorRef): Promise<void> {
    const { previousKey } = await this.identities.edit(
      editor,
      async (identity) => {
        requireAdmin(identity.editorRole)
        return identity.replaceEmblem(null)
      }
    )
    if (previousKey) await this.images.delete(previousKey)
  }
}
