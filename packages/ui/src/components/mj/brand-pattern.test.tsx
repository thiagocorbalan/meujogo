import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { BrandPattern } from "./brand-pattern.tsx"

describe("BrandPattern", () => {
  it("in the HTML of the server has no `style`, which a Content Security Policy refuses", () => {
    const html = renderToStaticMarkup(<BrandPattern pattern="impulse" opacity={0.06} />)

    expect(html).not.toContain("style=")
    expect(html).toContain('opacity="0.06"')
  })
})
