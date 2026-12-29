import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { stubImages } from "@meujogo/ui/lib/testing"
import { EmblemUpload } from "./emblem-upload.tsx"

const REFUSED = "Só imagem, até 5 MB."
let stub: ReturnType<typeof stubImages> | undefined

afterEach(() => {
  cleanup()
  stub?.restore()
  stub = undefined
})

function setUp(size: Parameters<typeof stubImages>[0] = { width: 800, height: 600 }) {
  stub = stubImages(size)
  const onFileChange = vi.fn<(file: File) => void>()
  const view = render(
    <EmblemUpload
      label="Emblema"
      name="Racha do Bolinha"
      currentUrl="https://api.test/uploads/old.webp"
      file={null}
      onFileChange={onFileChange}
    />
  )
  return { onFileChange, stub, ...view }
}

const input = () => screen.getByLabelText<HTMLInputElement>(/^Emblema/)
const picture = (type = "image/png") => new File(["foto"], "escudo.png", { type })
const choose = (file = picture()) => fireEvent.change(input(), { target: { files: [file] } })
const cropArea = () => screen.getByRole("application", { name: "Posição da imagem. Use as setas para mover." })
const useImage = () => screen.getByRole("button", { name: "Usar imagem" })

async function openCrop() {
  choose()
  await screen.findByRole("dialog", { name: "Enquadrar o emblema" })
  fireEvent.load(document.querySelector(".reactEasyCrop_Image")!)
  await waitFor(() => expect(useImage().hasAttribute("disabled")).toBe(false))
}

it("hands over the middle square when nothing is moved", async () => {
  const { onFileChange, stub } = setUp()
  await openCrop()
  expect(onFileChange).not.toHaveBeenCalled()

  fireEvent.click(useImage())

  await waitFor(() => expect(onFileChange).toHaveBeenCalledOnce())
  expect(stub.drawn).toEqual([{ from: [100, 0, 600, 600], side: 512 }])
  expect(onFileChange.mock.calls[0]?.[0].type).toBe("image/webp")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(input()))
})

it("crops with the keyboard: the arrows move and the slider zooms", async () => {
  const { onFileChange, stub } = setUp()
  await openCrop()
  const slider = screen.getByRole("slider", { name: "Aproximar" })
  expect([cropArea().tabIndex, slider.tabIndex]).toEqual([0, 0])

  fireEvent.keyDown(cropArea(), { key: "ArrowRight" })
  fireEvent.keyUp(cropArea(), { key: "ArrowRight" })
  fireEvent.click(useImage())
  await waitFor(() => expect(onFileChange).toHaveBeenCalledOnce())
  // Ten of the 300 px on the screen are twenty of the 600 of the image.
  expect(stub.drawn).toEqual([{ from: [80, 0, 600, 600], side: 512 }])

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  await openCrop()
  fireEvent.change(screen.getByRole("slider", { name: "Aproximar" }), { target: { value: "2" } })
  fireEvent.click(useImage())
  await waitFor(() => expect(onFileChange).toHaveBeenCalledTimes(2))
  expect(stub.drawn[1]).toEqual({ from: [250, 150, 300, 300], side: 300 })
})

it.each([
  ["Cancelar", () => fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))],
  ["Escape", () => fireEvent.keyDown(cropArea(), { key: "Escape" })],
])("%s keeps the emblem there was, and frees the picture when the field goes away", async (_name, leave) => {
  const { onFileChange, stub, unmount } = setUp()
  await openCrop()

  leave()

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(onFileChange).not.toHaveBeenCalled()
  expect(document.querySelector("img")?.src).toBe("https://api.test/uploads/old.webp")
  unmount()
  expect(stub.heldUrls.size).toBe(0)
})

it("CA4: refuses, before the crop, a file that says it is an image and does not open", async () => {
  const { onFileChange, stub } = setUp({ width: 0, height: 0, isBroken: true })

  choose(picture("image/jpeg"))

  const alert = await screen.findByRole("alert")
  expect(alert.textContent).toBe(REFUSED)
  expect(input().getAttribute("aria-describedby")).toBe(alert.id)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(onFileChange).not.toHaveBeenCalled()
  expect(stub.heldUrls.size).toBe(0)
})

it("CA4: refuses the wrong type and more than 5 MB without opening the file", () => {
  const { stub } = setUp()

  choose(picture("application/pdf"))
  expect(screen.getByRole("alert").textContent).toBe(REFUSED)

  const heavy = picture()
  Object.defineProperty(heavy, "size", { value: 5 * 1024 * 1024 + 1 })
  choose(heavy)
  expect(screen.getByRole("alert").textContent).toBe(REFUSED)
  expect(stub.heldUrls.size).toBe(0)
})

it("a second tap on the button crops only once", async () => {
  const { onFileChange } = setUp()
  await openCrop()

  fireEvent.click(useImage())
  fireEvent.click(useImage())

  await waitFor(() => expect(onFileChange).toHaveBeenCalled())
  await act(() => Promise.resolve())
  expect(onFileChange).toHaveBeenCalledOnce()
})

it.each([
  ["very tall", { width: 1, height: 4000 }, [0, 2000, 1, 1], 1],
  ["very wide", { width: 6000, height: 20 }, [2990, 0, 20, 20], 20],
])("crops a %s image", async (_case, size, from, side) => {
  const { onFileChange, stub } = setUp(size)
  await openCrop()

  fireEvent.click(useImage())

  await waitFor(() => expect(onFileChange).toHaveBeenCalledOnce())
  expect(stub.drawn).toEqual([{ from, side }])
})
