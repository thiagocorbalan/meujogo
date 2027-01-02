import type {
  PrivateImageStore,
  SavedPrivateImage,
} from "../../../kernel/private-image-store.js"
import { newPrivateImageKey, ownerOfImage } from "../domain/image-key.js"
import type { PrivateImageFiles } from "./ports/image-files.js"
import type { ImageProcessor } from "./ports/image-processor.js"
import type { WarningLog } from "./ports/warning-log.js"

export class PrivateImages implements PrivateImageStore {
  constructor(
    private readonly processor: ImageProcessor,
    private readonly files: PrivateImageFiles,
    private readonly log: WarningLog
  ) {}

  async save(ownerId: string, content: Uint8Array): Promise<string> {
    const key = newPrivateImageKey(ownerId)
    const image = await this.processor.process(content)
    try {
      await this.files.write(key, image)
    } catch (error) {
      // A full disk may leave part of the file behind.
      await this.delete(key)
      throw error
    }
    return key
  }

  async read(key: string): Promise<Uint8Array | null> {
    if (!ownerOfImage(key)) return null
    return this.files.read(key)
  }

  listSavedBefore(instant: Date): Promise<SavedPrivateImage[]> {
    return this.files.listSavedBefore(instant)
  }

  async delete(key: string): Promise<boolean> {
    if (!ownerOfImage(key)) return false
    try {
      await this.files.remove(key)
      return true
    } catch (error) {
      // The message of a file system error has the path, and so the key.
      this.log.warn(`A private image was not deleted: ${codeOf(error)}`)
      return false
    }
  }
}

function codeOf(error: unknown): string {
  const hasCode = error instanceof Error && "code" in error
  return hasCode ? String(error.code) : "unknown"
}
