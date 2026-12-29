import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { IdentityPreview } from "./identity-preview.tsx"

afterEach(cleanup)

it("shows the group in the top of the app and in the card of WhatsApp", () => {
  render(<IdentityPreview name="Racha do Bolinha" color="#2F6FD6" initialsColor="#FFFFFF" address="meujogo.app/g/racha" />)

  const sampleOf = (caption: string) => screen.getByText(caption).closest("figure")!
  const app = sampleOf("Assim fica no app")
  const card = sampleOf("Assim chega no WhatsApp")
  for (const sample of [app, card]) {
    expect(within(sample).getByText("Racha do Bolinha")).toBeDefined()
    expect(sample.querySelector<HTMLElement>('[data-slot="group-crest"]')?.style.backgroundColor).toBe("rgb(47, 111, 214)")
  }
  expect(app.querySelector('[data-slot="brand-mark"]')).not.toBeNull()
  expect(within(card).getByText("meujogo.app/g/racha")).toBeDefined()
})
