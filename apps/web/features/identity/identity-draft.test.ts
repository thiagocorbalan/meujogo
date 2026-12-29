import { expect, test } from "vitest"
import { changesOf, fadedColor, parseChanges, toSlug } from "./identity-draft"

const saved = { name: "Racha do Bolinha", slug: "racha-do-bolinha", accentColor: "#2F6FD6" }

test.each([
  ["Racha do Bolinha", "racha-do-bolinha"],
  ["  São João -- Várzea!! ", "sao-joao-varzea"],
  ["https://meujogo.app/g/Racha-Novo/ranking?aba=1", "racha-novo"],
  ["meujogo.app/g/racha", "racha"],
  ["🔥", ""],
  ["", ""],
])("reads the address %j as %j", (typed, slug) => {
  expect(toSlug(typed)).toBe(slug)
})

test("a field that only looks different is not a change", () => {
  expect(changesOf(saved, { name: " Racha do Bolinha ", slug: "Racha do Bolinha", accentColor: " 2f6fd6" })).toEqual({})
  expect(changesOf({ ...saved, accentColor: "" }, { accentColor: "  " })).toEqual({})
})

test("only what changed is sent, clean", () => {
  const changes = changesOf(saved, { name: saved.name, slug: "Racha Novo", accentColor: "8b4fd9" })
  expect(parseChanges(changes)).toEqual({ request: { slug: "racha-novo", accentColor: "#8B4FD9" }, errors: null })
})

test("no color is sent as `null`, and only when the group had one", () => {
  expect(parseChanges(changesOf(saved, { accentColor: "" }))).toEqual({ request: { accentColor: null }, errors: null })
  expect(parseChanges(changesOf(saved, { accentColor: "  " }))).toEqual({ request: { accentColor: null }, errors: null })
  expect(changesOf({ ...saved, accentColor: "" }, { accentColor: "" })).toEqual({})
})

test.each([
  ["name", "a".repeat(41), "O nome do grupo tem no máximo 40 caracteres."],
  ["name", "", "Dá um nome para o grupo."],
  ["slug", "", "Use só letras minúsculas sem acento, números e um hífen entre as palavras."],
  ["slug", "a".repeat(61), "O endereço do grupo tem no máximo 60 caracteres."],
  ["accentColor", "azul", "Escolha uma cor válida."],
  ["accentColor", "#FFF", "Escolha uma cor válida."],
  ["accentColor", "#F2C200", "Essa cor some no fundo claro. Que tal esta?"],
  ["accentColor", "#1C1426", "Essa cor some no fundo escuro. Que tal esta?"],
])("refuses %s %j", (field, text, message) => {
  expect(parseChanges({ [field]: text })).toEqual({ request: null, errors: { [field]: message } })
})

test("a name of 40 characters passes", () => {
  expect(parseChanges({ name: "a".repeat(40) }).errors).toBeNull()
})

test("suggests a color only for one that fades", () => {
  expect(fadedColor("#FFFFFF")?.suggestion).toBe("#8D8D8D")
  expect(fadedColor("#8D8D8D")).toBeNull()
  expect(fadedColor("azul")).toBeNull()
})
