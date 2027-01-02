import { ConfigService } from "@nestjs/config"
import { Global, Module } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { afterEach, beforeEach, expect, it } from "vitest"
import {
  PRIVATE_IMAGE_STORE,
  type PrivateImageStore,
} from "../../kernel/private-image-store.js"
import { ImagesModule } from "./images.module.js"

let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "images-module-"))
})

afterEach(async () => {
  await rm(root, { recursive: true })
})

async function privateImagesIn(folder?: string): Promise<PrivateImageStore> {
  const config = new ConfigService({
    BETTER_AUTH_URL: "https://api.test",
    UPLOADS_DIR: path.join(root, "uploads"),
    PRIVATE_UPLOADS_DIR: folder && path.join(root, folder),
  })

  @Global()
  @Module({
    providers: [{ provide: ConfigService, useValue: config }],
    exports: [ConfigService],
  })
  class ConfigOfTest {}

  const moduleRef = await Test.createTestingModule({
    imports: [ConfigOfTest, ImagesModule],
  }).compile()
  return moduleRef.get(PRIVATE_IMAGE_STORE)
}

it.each([
  [undefined, "uploads/private"],
  ["secret", "secret"],
])("keeps the private images of %s in %s", async (folder, expected) => {
  const images = await privateImagesIn(folder)
  const photo = sharp({
    create: { width: 8, height: 8, channels: 3, background: "#2E0B57" },
  })

  const key = await images.save(
    "0199a0a0-0000-7000-8000-000000000001",
    await photo.png().toBuffer()
  )

  expect(await readdir(path.join(root, expected))).toEqual([key])
})

it.each(["uploads", "uploads/", "other/../uploads"])(
  "does not start with the private images in %s, which is public",
  async (folder) => {
    await expect(privateImagesIn(folder)).rejects.toThrow("PRIVATE_UPLOADS_DIR")
  }
)
