import { NotFoundError } from "../../../kernel/domain-error.js"
import { isImageKey } from "../domain/image-key.js"
import type { ImageFiles } from "./ports/image-files.js"

export class ReadImage {
  constructor(private readonly files: Pick<ImageFiles, "read">) {}

  async execute(key: string): Promise<Uint8Array> {
    if (!isImageKey(key)) throw new NotFoundError()
    const content = await this.files.read(key)
    if (!content) throw new NotFoundError()
    return content
  }
}
