import { describe, expect, test } from "vitest"
import { readBatch } from "./batch-names"

const ZERO_WIDTH_SPACE = "\u200b"

describe("readBatch", () => {
  test("cleans the names and drops the lines with nothing to show", () => {
    expect(readBatch(`Guga\n\n  Dudu \r\n${ZERO_WIDTH_SPACE}\n`)).toEqual({ names: ["Guga", "Dudu"], error: null })
  })

  test("asks for a name when there is none", () => {
    expect(readBatch(" \n")).toEqual({ names: [], error: "Coloque pelo menos um nome." })
  })

  test("names the first of the longer ones, and cuts them all in the preview", () => {
    expect(readBatch(`Guga\n${"a".repeat(61)}\n${"b".repeat(5_000)}`)).toEqual({
      names: ["Guga", "a".repeat(60), "b".repeat(60)],
      error: `O nome “${"a".repeat(24)}…” tem mais de 60 caracteres.`,
    })
  })

  test.each([60, 100_000])("shows who is behind %i invisible characters", (count) => {
    expect(readBatch(`Dudu\n${ZERO_WIDTH_SPACE.repeat(count)}Guga`)).toEqual({
      names: ["Dudu", "Guga"],
      error: "O nome “Guga…” tem mais de 60 caracteres.",
    })
  })

  test("speaks of the number of names first, when there are also longer ones", () => {
    const lines = Array.from({ length: 201 }, () => "a".repeat(61))
    expect(readBatch(lines.join("\n"))).toEqual({ names: [], error: "São no máximo 200 nomes por vez." })
  })
})
