import { describe, expect, it } from "vitest"
import { NotFoundError } from "../kernel/domain-error.js"
import { UuidParamPipe } from "./uuid-param.pipe.js"

const pipe = new UuidParamPipe()

describe("UuidParamPipe", () => {
  it("lets a UUID through", () => {
    const id = "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f"
    expect(pipe.transform(id)).toBe(id)
  })

  it.each(["", "1", "me", "\u0000", "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f\n"])(
    "answers not found to %j",
    (id) => {
      expect(() => pipe.transform(id)).toThrow(NotFoundError)
    }
  )
})
