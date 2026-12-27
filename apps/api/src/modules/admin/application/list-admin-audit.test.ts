import { describe, expect, it } from "vitest"
import { ListAdminAudit } from "./list-admin-audit.js"
import type {
  AdminAuditLine,
  AdminAuditSlice,
} from "./ports/admin-audit-reader.js"

const LINES = Array.from({ length: 101 }, (_, index) => ({
  id: String(index),
})) as AdminAuditLine[]

function useCaseOver(lines: AdminAuditLine[]) {
  const slices: AdminAuditSlice[] = []
  const useCase = new ListAdminAudit({
    async list(slice) {
      slices.push(slice)
      return lines.slice(slice.offset, slice.offset + slice.limit)
    },
  })
  return { useCase, slices }
}

describe("ListAdminAudit", () => {
  it.each([
    [1, "0", 50, true],
    [2, "50", 50, true],
    [3, "100", 1, false],
    [4, undefined, 0, false],
  ])(
    "page %i starts at %s with %i lines, and more: %s",
    async (page, first, length, hasMore) => {
      const result = await useCaseOver(LINES).useCase.execute({ page })

      expect(result.lines[0]?.id).toBe(first)
      expect(result.lines).toHaveLength(length)
      expect(result.hasMore).toBe(hasMore)
    }
  )

  it("has no more after a page that is exactly full", async () => {
    const { useCase } = useCaseOver(LINES.slice(0, 50))

    expect(await useCase.execute({ page: 1 })).toMatchObject({ hasMore: false })
  })

  it("passes the target on", async () => {
    const { useCase, slices } = useCaseOver([])

    await useCase.execute({ page: 1, targetType: "group", targetId: "g" })

    expect(slices).toMatchObject([{ targetType: "group", targetId: "g" }])
  })
})
