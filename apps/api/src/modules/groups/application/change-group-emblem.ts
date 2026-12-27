import type { ImageStore } from "../../../kernel/image-store.js"
import { requireAdmin } from "../../../kernel/require-admin.js"
import type {
  EditorRef,
  GroupIdentityRepository,
} from "./ports/group-identity-repository.js"

export class ChangeGroupEmblem {
  constructor(
    private readonly identities: GroupIdentityRepository,
    private readonly images: ImageStore
  ) {}

  async execute(editor: EditorRef, content: Uint8Array): Promise<string> {
    const key = await this.images.save(content)
    const previousKey = await this.replace(editor, key)
    if (previousKey) await this.images.delete(previousKey)
    return this.images.urlOf(key)
  }

  private async replace(
    editor: EditorRef,
    key: string
  ): Promise<string | null> {
    try {
      const { previousKey } = await this.identities.edit(
        editor,
        async (identity) => {
          requireAdmin(identity.editorRole)
          return identity.replaceEmblem(key)
        }
      )
      return previousKey
    } catch (error) {
      await this.images.delete(key)
      throw error
    }
  }
}
