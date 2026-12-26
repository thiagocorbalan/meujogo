import { ImageQueueFullError } from "../../../kernel/image-errors.js"
import type { ImageProcessor } from "../application/ports/image-processor.js"

/** One image at a time: a single decode can take hundreds of megabytes. */
export class QueuedImageProcessor implements ImageProcessor {
  private pending = 0
  private last: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly processor: ImageProcessor,
    /** Counts the image being processed. */
    private readonly maxPending: number
  ) {}

  async process(content: Uint8Array): Promise<Uint8Array> {
    if (this.pending >= this.maxPending) throw new ImageQueueFullError()
    this.pending += 1
    const result = this.last.then(() => this.processor.process(content))
    this.last = result.then(
      () => undefined,
      () => undefined
    )
    try {
      return await result
    } finally {
      this.pending -= 1
    }
  }
}
