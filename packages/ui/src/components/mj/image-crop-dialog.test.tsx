import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { stubImages } from "@meujogo/ui/lib/testing"
import { ImageCropDialog } from "./image-crop-dialog.tsx"

afterEach(cleanup)

const styles = () => [...document.querySelectorAll("style")]

it("adds no `<style>` to the page, which a Content Security Policy refuses", async () => {
  const stub = stubImages({ width: 800, height: 600 })
  const fromFiles = styles()
  render(<ImageCropDialog title="Enquadrar" url="blob:photo" open onCancel={vi.fn()} onConfirm={vi.fn()} />)

  await screen.findByRole("dialog", { name: "Enquadrar" })
  fireEvent.load(document.querySelector(".reactEasyCrop_Image")!)
  await screen.findByRole("application")
  expect(styles()).toEqual(fromFiles)
  stub.restore()
})
