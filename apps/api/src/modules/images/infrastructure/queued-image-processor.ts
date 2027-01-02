import type { ImageProcessor } from "../application/ports/image-processor.js"
import type { ImageQueue } from "./image-queue.js"

/** Every processor shares the queue, so that the limit of memory is one for all. */
export class QueuedImageProcessor implements ImageProcessor {
  constructor(
    private readonly processor: ImageProcessor,
    private readonly queue: ImageQueue
  ) {}

  process(content: Uint8Array): Promise<Uint8Array> {
    return this.queue.add(() => this.processor.process(content))
  }
}
