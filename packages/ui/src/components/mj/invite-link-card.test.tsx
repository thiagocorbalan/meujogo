import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { InviteLinkCard } from "./invite-link-card.tsx"

afterEach(cleanup)

const URL = "https://meujogo.app/invite/abc"
const SHARE = "https://wa.me/?text=https%3A%2F%2Fmeujogo.app%2Finvite%2Fabc"

it("shows the link, which is only read and gets selected with the focus", () => {
  render(<InviteLinkCard url={URL} shareHref={SHARE} onCopy={() => {}} onReplace={() => {}} />)

  const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Link do convite" })
  fireEvent.focus(field)

  expect(field.value).toBe(URL)
  expect(field.readOnly).toBe(true)
  expect([field.selectionStart, field.selectionEnd]).toEqual([0, URL.length])
})

it("shares in another tab, which learns nothing about this page", () => {
  render(<InviteLinkCard url={URL} shareHref={SHARE} onCopy={() => {}} onReplace={() => {}} />)

  const link = screen.getByRole("link", { name: "Compartilhar no WhatsApp" })
  expect(link.getAttribute("href")).toBe(SHARE)
  expect(link.getAttribute("target")).toBe("_blank")
  expect(link.getAttribute("rel")).toBe("noopener noreferrer")
})

it("copies and asks for another link", () => {
  const onCopy = vi.fn()
  const onReplace = vi.fn()
  render(<InviteLinkCard url={URL} shareHref={SHARE} onCopy={onCopy} onReplace={onReplace} />)

  fireEvent.click(screen.getByRole("button", { name: "Copiar link" }))
  fireEvent.click(screen.getByRole("button", { name: "Gerar link novo" }))

  expect(onCopy).toHaveBeenCalledTimes(1)
  expect(onReplace).toHaveBeenCalledTimes(1)
})
