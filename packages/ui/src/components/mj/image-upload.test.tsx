import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ImageUpload } from "./image-upload.tsx"

const REFUSED = "Só imagem, até 5 MB."

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview")
  URL.revokeObjectURL = vi.fn()
})

afterEach(cleanup)

function imageFile({ type = "image/jpeg", bytes = 4 } = {}) {
  const file = new File(["foto"], "dudu.jpg", { type })
  Object.defineProperty(file, "size", { value: bytes })
  return file
}

function renderUpload(props: Partial<React.ComponentProps<typeof ImageUpload>> = {}) {
  const onFileChange = vi.fn()
  const view = render(<ImageUpload label="Foto" initials="DU" file={null} onFileChange={onFileChange} {...props} />)
  return { onFileChange, ...view }
}

const input = () => screen.getByLabelText<HTMLInputElement>(/^Foto/)
const choose = (file: File) => fireEvent.change(input(), { target: { files: [file] } })
const preview = () => document.querySelector("img")

it("is a file field that asks for images and shows the initials without a photo", () => {
  renderUpload()

  expect(input().type).toBe("file")
  expect(input().accept).toBe("image/jpeg,image/png,image/webp")
  expect(input().tabIndex).toBe(0)
  expect(screen.getByText("DU")).toBeDefined()
  expect(preview()).toBeNull()
})

it("hands over the chosen image", () => {
  const { onFileChange } = renderUpload()
  const photo = imageFile({ bytes: 5 * 1024 * 1024 })

  choose(photo)

  expect(onFileChange).toHaveBeenCalledExactlyOnceWith(photo)
  expect(screen.queryByRole("alert")).toBeNull()
})

it.each([
  ["a file that is not an image", imageFile({ type: "application/pdf" })],
  ["an image format the app does not take", imageFile({ type: "image/svg+xml" })],
  ["an image over 5 MB", imageFile({ bytes: 5 * 1024 * 1024 + 1 })],
])("CA6: refuses %s and links the message to the field", (_, file) => {
  const { onFileChange } = renderUpload()

  choose(file)

  expect(onFileChange).not.toHaveBeenCalled()
  const alert = screen.getByRole("alert")
  expect(alert.textContent).toBe(REFUSED)
  expect(input().getAttribute("aria-invalid")).toBe("true")
  expect(input().getAttribute("aria-describedby")).toBe(alert.id)
})

it("lets the server judge a file whose type the browser does not know", () => {
  const { onFileChange } = renderUpload()

  choose(imageFile({ type: "" }))

  expect(onFileChange).toHaveBeenCalledOnce()
})

it("forgets the refusal once a good image comes", () => {
  renderUpload()

  choose(imageFile({ type: "text/plain" }))
  choose(imageFile())

  expect(screen.queryByRole("alert")).toBeNull()
})

it("shows the error it is given", () => {
  renderUpload({ error: "Sem conexão. Tenta de novo em instantes." })

  expect(input().getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
})

it("previews the chosen file over the current photo and frees it afterwards", () => {
  const { rerender, unmount } = renderUpload({ currentUrl: "https://api.test/uploads/a.webp" })
  expect(preview()?.getAttribute("src")).toBe("https://api.test/uploads/a.webp")

  rerender(
    <ImageUpload label="Foto" initials="DU" currentUrl="https://api.test/uploads/a.webp" file={imageFile()} onFileChange={() => {}} />
  )
  expect(preview()?.getAttribute("src")).toBe("blob:preview")

  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview")
})

it("goes back to the initials when the photo does not load", () => {
  renderUpload({ currentUrl: "https://api.test/uploads/gone.webp" })

  fireEvent.error(preview()!)

  expect(preview()).toBeNull()
  expect(screen.getByText("DU")).toBeDefined()
})

it("locks the field when disabled", () => {
  renderUpload({ disabled: true })

  expect(input().disabled).toBe(true)
})
