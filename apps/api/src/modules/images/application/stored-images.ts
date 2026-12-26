import type { ImageStore } from "../../../kernel/image-store.js"
import { newImageKey } from "../domain/image-key.js"
import type { ImageFiles } from "./ports/image-files.js"
import type { ImageProcessor } from "./ports/image-processor.js"

export interface WarningLog {
  warn(message: string): void
}

export class StoredImages implements ImageStore {
  constructor(
    private readonly processor: ImageProcessor,
    private readonly files: Omit<ImageFiles, "read">,
    private readonly log: WarningLog,
    private readonly publicUrl: string
  ) {}

  async save(content: Uint8Array): Promise<string> {
    const image = await this.processor.process(content)
    const key = newImageKey()
    await this.files.write(key, image)
    return key
  }

  async delete(key: string): Promise<void> {
    try {
      await this.files.remove(key)
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown"
      this.log.warn(`Image ${key} was not deleted: ${reason}`)
    }
  }

  urlOf(key: string): string {
    return `${new URL(this.publicUrl).origin}/uploads/${key}`
  }
}
