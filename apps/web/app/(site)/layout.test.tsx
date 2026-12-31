// @vitest-environment node
import { renderToString } from "react-dom/server"
import { expect, it, vi } from "vitest"
import RootLayout from "./layout"

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers({ "x-nonce": "bm9uY2U=" })) }))
vi.mock("../fonts", () => ({ lexend: {}, manrope: {}, rajdhani: {} }))

it("the script that sets the theme carries the nonce of the answer", async () => {
  const html = renderToString(await RootLayout({ children: "conteúdo" }))
  const scripts = html.match(/<script[^>]*>/g)

  expect(scripts).toHaveLength(1)
  expect(scripts?.[0]).toContain('nonce="bm9uY2U="')
  expect(html).not.toMatch(/<[^>]+ style=/)
})
