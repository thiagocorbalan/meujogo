import {
  Controller,
  Get,
  Global,
  Inject,
  Module,
  Param,
  type INestApplication,
} from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
import { FEATURE_FLAGS, type FeatureFlags } from "../../kernel/feature-flags.js"
import { AUTHORIZE_SUPERADMIN } from "../../kernel/superadmin-access.js"
import { adminProviders } from "../../testing/admin-providers.js"
import {
  GROUP_FLAG_READER,
  type GroupFlagReader,
} from "./application/ports/group-flag-reader.js"
import { FlagsModule } from "./flags.module.js"

@Controller("asks")
class AskingController {
  constructor(
    @Inject(FEATURE_FLAGS) private readonly flags: FeatureFlags<string>
  ) {}

  @Get(":groupId")
  async ask(@Param("groupId") groupId: string) {
    return [
      await this.flags.isEnabled("novo", groupId),
      await this.flags.isEnabled("outro", groupId),
      await this.flags.listEnabled(groupId),
    ]
  }
}

@Module({ controllers: [AskingController] })
class AnotherModule {}

const shared = [
  { provide: DATABASE, useValue: null },
  { provide: AUTHORIZE_SUPERADMIN, useValue: null },
  ...adminProviders(),
]

@Global()
@Module({
  providers: shared,
  exports: shared.map((provider) =>
    "provide" in provider ? provider.provide : provider
  ),
})
class SharedModule {}

let isOn: boolean
let reads: string[]
let app: INestApplication
let url: string

beforeEach(async () => {
  isOn = false
  reads = []
  const reader: GroupFlagReader = {
    listFor: async (groupId) => {
      reads.push(groupId)
      return [{ key: "novo", enabledByDefault: isOn, override: null }]
    },
  }
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      FlagsModule,
      AnotherModule,
    ],
  })
    .overrideProvider(GROUP_FLAG_READER)
    .useValue(reader)
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

const ask = async (groupId: string): Promise<unknown> =>
  (await fetch(`${url}/asks/${groupId}`)).json()

describe("FlagsModule (UC-36)", () => {
  it("reads the group once per request, and the next one sees the change", async () => {
    expect(await ask("racha")).toEqual([false, false, []])
    expect(reads).toEqual(["racha"])

    isOn = true

    expect(await ask("racha")).toEqual([true, false, ["novo"]])
    expect(reads).toEqual(["racha", "racha"])
  })

  it("does not share the reading between requests at the same time", async () => {
    await Promise.all([ask("racha"), ask("racha")])

    expect(reads).toEqual(["racha", "racha"])
  })
})
