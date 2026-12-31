import { realpathSync } from "node:fs"
import { expect, it, onTestFinished, vi } from "vitest"
import "./instrumentation-client"

it("Zod checks what the API sent without trying to compile code, which the policy refuses", async () => {
  const compile = vi.fn()
  onTestFinished(() => void vi.unstubAllGlobals())
  vi.stubGlobal(
    "Function",
    new Proxy(Function, {
      construct(target, code) {
        compile()
        return Reflect.construct(target, code)
      },
    })
  )
  const { healthResponseSchema } = await import("@meujogo/shared")

  expect(healthResponseSchema.parse({ status: "ok", db: "up" })).toEqual({ status: "ok", db: "up" })
  expect(compile).not.toHaveBeenCalled()
})

it("there is one Zod, so that the setting reaches the schemas of the shared package", () => {
  expect(realpathSync("node_modules/zod")).toBe(realpathSync("../../packages/shared/node_modules/zod"))
})
