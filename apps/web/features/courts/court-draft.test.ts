import { DEFAULT_VEST_SET } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { changesTo, checkVests, fieldsOf, parseNew, vestErrorsOf } from "./court-draft"
import { courtOf } from "./test-support"

const arena = courtOf({ name: "Arena", address: "Rua A, 10" })

test("a new court starts empty, with the default vests", () => {
  expect(fieldsOf(null)).toEqual({ name: "", address: "", mapsUrl: "", vestSet: DEFAULT_VEST_SET })
})

describe("changesTo", () => {
  test("carries only the fields that differ from the court", () => {
    expect(changesTo(arena, { name: "Arena", address: " Rua B " })).toEqual({ values: { address: "Rua B" }, errors: null })
  })

  test("an emptied address is removed", () => {
    expect(changesTo(arena, { address: "" }).values).toEqual({ address: null })
  })

  test("a court that never had a name can change the rest without one", () => {
    expect(changesTo(courtOf({ name: null }), { name: "", mapsUrl: "https://maps.app/x" })).toEqual({
      values: { mapsUrl: "https://maps.app/x" },
      errors: null,
    })
  })

  test("a name cannot be emptied", () => {
    expect(changesTo(arena, { name: " " }).errors).toEqual({ name: "Dá um nome para a quadra." })
  })

  test("the order of the vests is a change", () => {
    const vestSet = arena.vestSet.toReversed()
    expect(changesTo(arena, { vestSet }).values).toEqual({ vestSet })
    expect(changesTo(arena, { vestSet: [...arena.vestSet] }).values).toEqual({})
  })
})

test("parseNew gives an error to each field that has one", () => {
  expect(parseNew({ ...fieldsOf(null), mapsUrl: "javascript:alert(1)" }).errors).toEqual({
    name: "Dá um nome para a quadra.",
    mapsUrl: "Cole um link que comece com http:// ou https://.",
  })
})

test("checkVests applies the contract to the list, by position", () => {
  const [yellow] = arena.vestSet
  expect(checkVests(arena.vestSet)).toEqual({})
  expect(checkVests([...arena.vestSet, { ...yellow, name: "amarelo " }])).toEqual({
    items: { 3: { hex: "Essa cor já está na lista.", name: "Já tem uma cor com esse nome." } },
  })
  expect(checkVests(Array.from({ length: 31 }, () => yellow))).toEqual({ list: "São no máximo 30 cores." })
})

test("vestErrorsOf splits the errors of the API between the list and each color", () => {
  expect(vestErrorsOf({ name: "x", vestSet: "Faltam cores.", "vestSet.2.hex": "Repetida.", "vestSet.0": "Torta." })).toEqual({
    list: "Faltam cores.",
    items: { 0: { hex: "Torta." }, 2: { hex: "Repetida." } },
  })
})
