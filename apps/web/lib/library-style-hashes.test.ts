import { createHash } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, onTestFinished } from "vitest"
import "@meujogo/ui/components/ui/sonner"
import nextConfig from "../next.config"
import { sonnerStyleHash } from "./library-style-hashes"

const hashOf = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`

it("the policy allows the style that Sonner puts on the page, and the empty one it starts from", () => {
  const styles = [...document.head.querySelectorAll("style")].map((style) => style.textContent)

  expect(styles).toHaveLength(1)
  expect(styles[0]).toContain("[data-sonner-toaster]")
  expect(nextConfig.env?.CSP_STYLE_HASHES?.split(" ")).toEqual([hashOf(""), hashOf(styles[0])])
})

it("says where it looked when the style of Sonner is not found", () => {
  const folder = mkdtempSync(join(tmpdir(), "sonner-"))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const file = join(folder, "index.mjs")
  writeFileSync(file, "export const toast = () => {}")

  expect(() => sonnerStyleHash(file)).toThrow(`The style of Sonner was not found in ${file}`)
})
