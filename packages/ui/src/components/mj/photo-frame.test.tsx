import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"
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

describe("a photo that did not open", () => {
  const image = () => document.querySelector("img")
  const fail = () => fireEvent.error(image()!)
  const comeBack = () => act(() => void window.dispatchEvent(new Event("online")))
  const read = (readAt: number) => <PhotoFrame source={SAVED} readAt={readAt} alt="Foto do campeão" fallback={<p>Sem foto</p>} />

  test.each([
    ["the connection is back", () => comeBack()],
    ["its address is read again", (rerender: (ui: React.ReactNode) => void) => rerender(read(2))],
  ])("is tried again when %s, and only shows up once it opens", (_, happen) => {
    const { rerender } = render(read(1))
    fail()
    expect(image()).toBeNull()

    happen(rerender)
    expect(image()?.getAttribute("src")).toBe(SAVED)
    expect(screen.queryByRole("img")).toBeNull()
    expect(screen.getByText("Sem foto")).toBeDefined()

    fireEvent.load(image()!)
    expect(screen.getByRole("img", { name: "Foto do campeão" })).toBeDefined()
    expect(screen.queryByText("Sem foto")).toBeNull()
  })

  test("is not tried by itself after each failure", () => {
    const { rerender } = render(read(1))
    fail()
    rerender(read(2))
    fail()
    rerender(read(2))

    expect(image()).toBeNull()
  })

  test("can have something else in its place than no photo has, which tries it again", () => {
    const onReopen = vi.fn()
    const unopened = vi.fn(({ retry }: { retry: () => void }) => <button onClick={retry}>Tentar de novo</button>)
    render(<PhotoFrame source={SAVED} alt="Foto do campeão" fallback={<p>Sem foto</p>} unopened={unopened} onReopen={onReopen} />)
    fail()
    expect(screen.queryByText("Sem foto")).toBeNull()

    fireEvent.click(screen.getByRole("button"))
    expect(unopened).toHaveBeenLastCalledWith(expect.objectContaining({ isRetrying: true }))
    fireEvent.load(image()!)
    expect(onReopen).toHaveBeenCalledOnce()
    expect(screen.queryByRole("button")).toBeNull()
  })
})
