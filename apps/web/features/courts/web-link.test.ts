import { expect, test } from "vitest"
import { isWebLink } from "./web-link"

test.each([
  ["https://maps.app.goo.gl/7kQ2", true],
  ["HTTP://maps.example.com", true],
  ["javascript:alert(1)", false],
  ["data:text/html,https://a.com", false],
  ["//maps.example.com", false],
])("%s can be a link: %s", (url, isLink) => {
  expect(isWebLink(url)).toBe(isLink)
})
