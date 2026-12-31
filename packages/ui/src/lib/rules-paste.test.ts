import { afterEach, expect, it, vi } from "vitest"
import { cleanPastedHtml, pastedHtmlParser } from "./rules-paste.ts"

afterEach(() => vi.restoreAllMocks())

/** As a page with a Content Security Policy does: a `style` written in HTML stays as text and styles nothing. */
function readAsUnderPolicy(html: string) {
  const { body } = document.implementation.createHTMLDocument()
  body.innerHTML = html
  const refused = body.querySelectorAll("[style]").length
  body.querySelectorAll("[style]").forEach((element) => element.removeAttribute("style"))
  return { body, refused }
}

const marksOf = (html: string) => {
  const { body, refused } = readAsUnderPolicy(cleanPastedHtml(html))
  const found: string[] = []
  pastedHtmlParser.parseSlice(body).content.descendants((node) => {
    if (node.isText) found.push([node.text, ...node.marks.map(({ type }) => type.name)].join(" "))
  })
  return { found, refused }
}

it.each([
  ["Google Docs", `<b style="font-weight:normal"><span style="font-weight:700">um</span><span style="font-weight:400;font-style:italic">dois</span></b>`, ["um strong", "dois em"]],
  ["a bold that is not", `<b style="font-weight:400">um</b>`, ["um"]],
  ["a whole paragraph", `<p style="font-weight: bold !important; background: url(&quot;;font-style:italic&quot;)">um</p>`, ["um strong"]],
  ["plain tags", "<b>um</b><i>dois</i>", ["um strong", "dois em"]],
])("keeps the bold and the italic of %s where the policy refuses `style`", (_, html, found) => {
  expect(marksOf(html)).toEqual({ found, refused: 0 })
})

it("keeps the spaces that the style asks for", () => {
  expect(marksOf(`<p style="white-space:pre-wrap">um  dois</p>`).found).toEqual(["um  dois"])
})

it("does not turn into a plain span the one that had a style, whose hard space the editor would change", () => {
  expect(cleanPastedHtml(`<span style="font-weight:400">\u00a0</span>`)).toContain('class=""')
})
