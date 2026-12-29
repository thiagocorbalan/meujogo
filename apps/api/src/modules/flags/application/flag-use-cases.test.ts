import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { FlagExistsError, FlagInUseError } from "../domain/flag-errors.js"
import type { Flag, FlagOverride } from "../domain/flag.js"
import { ChangeFlagDefault } from "./change-flag-default.js"
import { CreateFlag } from "./create-flag.js"
import type { OverrideChange, OverrideRef } from "./ports/flag-repository.js"
import { RemoveFlagOverride } from "./remove-flag-override.js"
import { RemoveFlag } from "./remove-flag.js"
import { SetFlagOverride } from "./set-flag-override.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const NEW_FLAG = { key: "novo", description: "Teste" }
const FLAG: Flag = {
  ...NEW_FLAG,
  enabledByDefault: false,
  createdAt: NOW,
  overrides: [],
}
const CHANGE: OverrideChange = {
  key: "novo",
  groupId: "racha",
  enabled: true,
  updatedBy: "founder",
}
const OVERRIDE: FlagOverride = {
  group: { id: "racha", name: "Racha" },
  enabled: true,
  updatedBy: "founder",
  updatedAt: NOW,
}

describe("CreateFlag (RN-202)", () => {
  it("answers the flag as it was saved", async () => {
    const createFlag = new CreateFlag({
      create: async (flag) => ({ ...FLAG, ...flag }),
    })

    await expect(createFlag.execute(NEW_FLAG)).resolves.toEqual(FLAG)
  })

  it("refuses a key that is taken", async () => {
    const createFlag = new CreateFlag({ create: async () => null })

    await expect(createFlag.execute(NEW_FLAG)).rejects.toThrow(FlagExistsError)
  })
})

describe("ChangeFlagDefault (RN-200)", () => {
  const changeFlagDefault = new ChangeFlagDefault({
    changeDefault: async (key, enabledByDefault) =>
      key === FLAG.key
        ? { flag: { ...FLAG, enabledByDefault }, previous: false }
        : null,
  })

  it("answers the flag and the value before", async () => {
    await expect(changeFlagDefault.execute("novo", true)).resolves.toEqual({
      flag: { ...FLAG, enabledByDefault: true },
      previous: false,
    })
  })

  it("does not find a flag that is not registered", async () => {
    await expect(changeFlagDefault.execute("outro", true)).rejects.toThrow(
      NotFoundError
    )
  })
})

describe("RemoveFlag (RN-202)", () => {
  function removing(registered: string[], keysInCode: string[] = []) {
    const left = new Set(registered)
    const removeFlag = new RemoveFlag(
      {
        exists: async (key) => left.has(key),
        remove: async (key) => (left.delete(key) ? { previous: true } : null),
      },
      keysInCode
    )
    return { removeFlag, left }
  }

  it("removes only that flag, and answers the value before", async () => {
    const { removeFlag, left } = removing(["novo", "outro"], ["outro"])

    await expect(removeFlag.execute("novo")).resolves.toEqual({
      previous: true,
    })
    expect([...left]).toEqual(["outro"])
  })

  it("keeps a flag that the code still uses", async () => {
    const { removeFlag, left } = removing(["novo"], ["novo"])

    await expect(removeFlag.execute("novo")).rejects.toThrow(FlagInUseError)
    expect([...left]).toEqual(["novo"])
  })

  it.each([[[]], [["novo"]]])(
    "does not find a flag that is not registered, with %j in the code",
    async (keysInCode) => {
      const { removeFlag } = removing([], keysInCode)

      await expect(removeFlag.execute("novo")).rejects.toThrow(NotFoundError)
    }
  )
})

describe("SetFlagOverride (RN-200)", () => {
  it("hands the change over and answers the exception and the value before", async () => {
    const received: OverrideChange[] = []
    const setFlagOverride = new SetFlagOverride({
      setOverride: async (change) => {
        received.push(change)
        return { override: OVERRIDE, previous: null }
      },
    })

    await expect(setFlagOverride.execute(CHANGE)).resolves.toEqual({
      override: OVERRIDE,
      previous: null,
    })
    expect(received).toEqual([CHANGE])
  })

  it("does not find a flag or a group that does not exist", async () => {
    const setFlagOverride = new SetFlagOverride({
      setOverride: async () => null,
    })

    await expect(setFlagOverride.execute(CHANGE)).rejects.toThrow(NotFoundError)
  })
})

describe("RemoveFlagOverride (RN-200)", () => {
  const removeFlagOverride = new RemoveFlagOverride({
    removeOverride: async ({ key, groupId }: OverrideRef) =>
      key === "novo" && groupId === "racha" ? { previous: false } : null,
  })

  it("answers the value before", async () => {
    await expect(
      removeFlagOverride.execute({ key: "novo", groupId: "racha" })
    ).resolves.toEqual({ previous: false })
  })

  it.each([
    { key: "outro", groupId: "racha" },
    { key: "novo", groupId: "pelada" },
  ])("does not find the exception %j", async (target) => {
    await expect(removeFlagOverride.execute(target)).rejects.toThrow(
      NotFoundError
    )
  })
})
