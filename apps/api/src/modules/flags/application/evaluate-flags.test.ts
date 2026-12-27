import { describe, expect, it } from "vitest"
import type { FeatureFlags } from "../../../kernel/feature-flags.js"
import type { FeatureFlagKey } from "@meujogo/shared"
import { EvaluateFlags } from "./evaluate-flags.js"
import type { GroupFlag } from "./ports/group-flag-reader.js"

const flag = (
  key: string,
  enabledByDefault: boolean,
  override: boolean | null
): GroupFlag => ({ key, enabledByDefault, override })

function flagsOf(groups: Record<string, GroupFlag[]>) {
  return new EvaluateFlags({
    listFor: async (groupId) => groups[groupId] ?? [],
  })
}

const KEY = "novo_sorteio" as never

describe("EvaluateFlags (RN-200, RN-201)", () => {
  it.each([
    [false, null, false],
    [false, true, true],
    [false, false, false],
    [true, null, true],
    [true, true, true],
    [true, false, false],
  ])(
    "with the default %j and the exception %j answers %j",
    async (enabledByDefault, override, expected) => {
      const flags = flagsOf({
        racha: [flag("novo_sorteio", enabledByDefault, override)],
      })

      await expect(flags.isEnabled(KEY, "racha")).resolves.toBe(expected)
      await expect(flags.listEnabled("racha")).resolves.toEqual(
        expected ? ["novo_sorteio"] : []
      )
    }
  )

  it("keeps the exception inside its group", async () => {
    const flags = flagsOf({
      racha: [flag("novo_sorteio", false, true)],
      pelada: [flag("novo_sorteio", false, null)],
    })

    await expect(flags.isEnabled(KEY, "racha")).resolves.toBe(true)
    await expect(flags.isEnabled(KEY, "pelada")).resolves.toBe(false)
  })

  it("takes a flag that is not registered as off", async () => {
    const flags = flagsOf({ racha: [flag("outra", true, null)] })

    await expect(flags.isEnabled(KEY, "racha")).resolves.toBe(false)
  })

  it("only takes a key from the list of the code", () => {
    const flags: FeatureFlags<FeatureFlagKey> = flagsOf({})

    // @ts-expect-error -- the key is not in FEATURE_FLAG_KEYS
    void flags.isEnabled("not_in_the_list", "racha")
  })
})
