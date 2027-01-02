import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { PhotoFrame } from "./photo-frame.tsx"

const SAVED = "https://api.test/champion-photo?v=1"
const frame = (source: string | File | null) => <PhotoFrame source={source} alt="Foto do campeão" fallback={<p>Sem foto</p>} />

afterEach(cleanup)

test("says what the photo is and does not tell its address where it came from", () => {
  render(frame(SAVED))

  const photo = screen.getByRole("img", { name: "Foto do campeão" })
  expect(photo.getAttribute("src")).toBe(SAVED)
  expect(photo.getAttribute("referrerpolicy")).toBe("no-referrer")
  expect(screen.queryByText("Sem foto")).toBeNull()
})

test("a photo that does not open is the same as none, until there is another one", () => {
  const { rerender } = render(frame(null))
  expect(screen.getByText("Sem foto")).toBeDefined()

  rerender(frame(SAVED))
  fireEvent.error(screen.getByRole("img"))
  expect(screen.queryByRole("img")).toBeNull()
  expect(screen.getByText("Sem foto")).toBeDefined()

  rerender(frame(`${SAVED}2`))
  expect(screen.getByRole("img")).toBeDefined()
})

test("shows a file that was not sent yet, and lets go of it", () => {
  URL.createObjectURL = vi.fn(() => "blob:preview")
  URL.revokeObjectURL = vi.fn()
  const { unmount } = render(frame(new File(["foto"], "time.jpg")))
  expect(screen.getByRole("img").getAttribute("src")).toBe("blob:preview")

  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview")
})
