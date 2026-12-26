import { Global, Logger, Module, type Provider } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import path from "node:path"
import type { Env } from "../../config/env.js"
import { IMAGE_STORE, MAX_IMAGES_IN_FLIGHT } from "../../kernel/image-store.js"
import {
  IMAGE_FILES,
  type ImageFiles,
} from "./application/ports/image-files.js"
import {
  IMAGE_PROCESSOR,
  type ImageProcessor,
} from "./application/ports/image-processor.js"
import { ReadImage } from "./application/read-image.js"
import { StoredImages } from "./application/stored-images.js"
import { DiskImageFiles } from "./infrastructure/disk-image-files.js"
import { QueuedImageProcessor } from "./infrastructure/queued-image-processor.js"
import { SharpImageProcessor } from "./infrastructure/sharp-image-processor.js"
import { UploadsController } from "./presentation/uploads.controller.js"

const API_ROOT = path.resolve(import.meta.dirname, "../../..")

const providers: Provider[] = [
  {
    provide: IMAGE_PROCESSOR,
    useFactory: () =>
      new QueuedImageProcessor(new SharpImageProcessor(), MAX_IMAGES_IN_FLIGHT),
  },
  {
    provide: IMAGE_FILES,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      new DiskImageFiles(
        path.resolve(API_ROOT, config.get("UPLOADS_DIR", { infer: true }))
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
  exports: [IMAGE_STORE],
})
export class ImagesModule {}
