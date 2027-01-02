import { Global, Logger, Module, type Provider } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import path from "node:path"
import type { Env } from "../../config/env.js"
import { IMAGE_STORE, MAX_IMAGES_IN_FLIGHT } from "../../kernel/image-store.js"
import { PRIVATE_IMAGE_STORE } from "../../kernel/private-image-store.js"
import {
  IMAGE_FILES,
  type ImageFiles,
} from "./application/ports/image-files.js"
import {
  IMAGE_PROCESSOR,
  type ImageProcessor,
} from "./application/ports/image-processor.js"
import { PrivateImages } from "./application/private-images.js"
import { ReadImage } from "./application/read-image.js"
import { StoredImages } from "./application/stored-images.js"
import { DiskImageFiles } from "./infrastructure/disk-image-files.js"
import { ImageQueue } from "./infrastructure/image-queue.js"
import { PrivateDiskImageFiles } from "./infrastructure/private-disk-image-files.js"
import { QueuedImageProcessor } from "./infrastructure/queued-image-processor.js"
import {
  SharpSquareImage,
  SharpWholeImage,
} from "./infrastructure/sharp-images.js"
import { UploadsController } from "./presentation/uploads.controller.js"

const API_ROOT = path.resolve(import.meta.dirname, "../../..")

/** Falls back to a folder of the other one, whose keys never have a `/`. */
function privateDirectoryOf(config: ConfigService<Env, true>): string {
  const uploads = uploadsDirectoryOf(config)
  const chosen = config.get("PRIVATE_UPLOADS_DIR", { infer: true })
  const directory = chosen
    ? path.resolve(API_ROOT, chosen)
    : path.join(uploads, "private")
  if (directory === uploads) {
    throw new Error("PRIVATE_UPLOADS_DIR cannot be the same as UPLOADS_DIR")
  }
  return directory
}

function uploadsDirectoryOf(config: ConfigService<Env, true>): string {
  return path.resolve(API_ROOT, config.get("UPLOADS_DIR", { infer: true }))
}

const providers: Provider[] = [
  {
    provide: ImageQueue,
    useFactory: () => new ImageQueue(MAX_IMAGES_IN_FLIGHT),
  },
  {
    provide: IMAGE_PROCESSOR,
    inject: [ImageQueue],
    useFactory: (queue: ImageQueue) =>
      new QueuedImageProcessor(new SharpSquareImage(), queue),
  },
  {
    provide: IMAGE_FILES,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      new DiskImageFiles(uploadsDirectoryOf(config)),
  },
  {
    provide: PRIVATE_IMAGE_STORE,
    inject: [ImageQueue, ConfigService],
    useFactory: (queue: ImageQueue, config: ConfigService<Env, true>) =>
      new PrivateImages(
        new QueuedImageProcessor(new SharpWholeImage(), queue),
        new PrivateDiskImageFiles(privateDirectoryOf(config)),
        new Logger("Images")
      ),
  },
  {
    provide: IMAGE_STORE,
    inject: [IMAGE_PROCESSOR, IMAGE_FILES, ConfigService],
    useFactory: (
      processor: ImageProcessor,
      files: ImageFiles,
      config: ConfigService<Env, true>
    ) =>
      new StoredImages(
        processor,
        files,
        new Logger("Images"),
        config.get("BETTER_AUTH_URL", { infer: true })
      ),
  },
  {
    provide: ReadImage,
    inject: [IMAGE_FILES],
    useFactory: (files: ImageFiles) => new ReadImage(files),
  },
]

@Global()
@Module({
  controllers: [UploadsController],
  providers,
  exports: [IMAGE_STORE, PRIVATE_IMAGE_STORE],
})
export class ImagesModule {}
