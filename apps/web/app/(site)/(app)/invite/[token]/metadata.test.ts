import { expect, test } from "vitest"
import { metadata as layout } from "./layout"
import { metadata as invite } from "./page"
import { metadata as wait } from "./pending/page"
import { metadata as rules } from "./rules/page"

test("each screen of the invite has its own title, without the group", () => {
  expect([invite.title, rules.title, wait.title]).toEqual(["Convite", "Regras do grupo", "Pedido de entrada"])
})

test("none of them is indexed", () => {
  expect(layout.robots).toEqual({ index: false, follow: false })
  expect([invite, rules, wait].some((page) => "robots" in page)).toBe(false)
})
