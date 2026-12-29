import { createGroupRequestSchema, DEFAULT_VEST_SET } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import {
  answersOf,
  errorsOf,
  firstMissingStep,
  INITIAL_ANSWERS,
  readStep,
  stepOfError,
  toRequest,
  withoutErrorsOf,
  type GroupAnswers,
} from "./group-draft"

const answers: GroupAnswers = {
  accountName: "Guga",
  name: "Racha do Bolinha",
  goalkeeperMode: "per_team",
  fieldPlayersPerTeam: 6,
  rotationMode: "winner_stays",
  venue: { name: "Arena", address: "", mapsUrl: "", vestSet: DEFAULT_VEST_SET },
}

describe("toRequest", () => {
  test("sends every answer, and what was left empty in the court as nothing", () => {
    expect(toRequest(answers)).toEqual({
      name: "Racha do Bolinha",
      goalkeeperMode: "per_team",
      fieldPlayersPerTeam: 6,
      rotationMode: "winner_stays",
      venue: { name: "Arena", address: null, mapsUrl: null, vestSet: DEFAULT_VEST_SET },
    })
  })

  test("leaves out the steps without an answer, for the API to use its defaults", () => {
    const request = toRequest(answersOf([1], answers))

    expect(JSON.parse(JSON.stringify(request))).toEqual({ name: "Racha do Bolinha" })
    expect(createGroupRequestSchema.safeParse(request).success).toBe(true)
  })

  test("takes the answers of the steps that are done", () => {
    expect(toRequest(answersOf([1, 2], answers))).toMatchObject({ goalkeeperMode: "per_team" })
    expect(answersOf([3], answers)).toEqual({ fieldPlayersPerTeam: 6, rotationMode: "winner_stays" })
  })
})

describe("errorsOf", () => {
  test.each([
    [2, "goalkeeperMode"],
    [3, "fieldPlayersPerTeam"],
    [3, "rotationMode"],
  ] as const)("step %i does not go on without %s", (step, field) => {
    const incomplete = { ...answers, [field]: undefined } as unknown as GroupAnswers

    expect(Object.keys(errorsOf(step, incomplete, false))).toEqual([field])
  })

  test("has none for the answers of every step", () => {
    for (const step of [1, 2, 3, 4] as const) expect(errorsOf(step, answers, true)).toEqual({})
  })

  test.each([
    ["", "Dá um nome para o grupo."],
    ["   ", "Dá um nome para o grupo."],
    ["a".repeat(41), "O nome do grupo tem no máximo 40 caracteres."],
  ])("RN-015: refuses %j as the name of the group", (name, text) => {
    expect(errorsOf(1, { ...answers, name }, false)).toEqual({ name: text })
  })

  test("RN-015: accepts 40 characters", () => {
    expect(errorsOf(1, { ...answers, name: "a".repeat(40) }, false)).toEqual({})
  })

  test.each([
    ["", "Escreva como te chamam."],
    ["a".repeat(61), "O nome tem no máximo 60 caracteres."],
  ])("RN-151: refuses %j as the name of the person, when it was asked", (accountName, text) => {
    expect(errorsOf(1, { ...answers, accountName }, true)).toEqual({ accountName: text })
    expect(errorsOf(1, { ...answers, accountName }, false)).toEqual({})
  })

  test("asks for one of the goalkeeper options", () => {
    expect(errorsOf(2, INITIAL_ANSWERS, false)).toEqual({ goalkeeperMode: "Escolha uma das opções." })
  })

  test.each([null, 2, 12])("RN-011: refuses %j players", (fieldPlayersPerTeam) => {
    expect(errorsOf(3, { ...answers, fieldPlayersPerTeam }, false)).toEqual({ fieldPlayersPerTeam: "Use um número inteiro, entre 3 e 11." })
  })

  test("points at each field of the court, with the path of the API", () => {
    const venue = { ...answers.venue, name: "", mapsUrl: "maps" }

    expect(errorsOf(4, { ...answers, venue }, false)).toEqual({
      "venue.name": "Dá um nome para a quadra.",
      "venue.mapsUrl": "Cole um link que comece com http:// ou https://.",
    })
  })
})

test("firstMissingStep is the first one that cannot be left yet", () => {
  expect(firstMissingStep(INITIAL_ANSWERS, false)).toBe(1)
  expect(firstMissingStep({ ...answers, accountName: "" }, true)).toBe(1)
  expect(firstMissingStep({ ...answers, goalkeeperMode: null }, false)).toBe(2)
  expect(firstMissingStep({ ...answers, fieldPlayersPerTeam: null }, false)).toBe(3)
  expect(firstMissingStep(answers, false)).toBe(4)
})

test.each([
  ["accountName", 1],
  ["name", 1],
  ["goalkeeperMode", 2],
  ["fieldPlayersPerTeam", 3],
  ["rotationMode", 3],
  ["venue", 4],
  ["venue.vestSet.0.hex", 4],
  ["requestId", null],
])("stepOfError takes %s to the step %j", (path, step) => {
  expect(stepOfError(path)).toBe(step)
})

test("withoutErrorsOf drops the errors of a field and of what is inside it", () => {
  const errors = { name: "a", "venue.name": "b", "venue.vestSet": "c", "venue.vestSet.0.hex": "d" }

  expect(withoutErrorsOf(errors, ["venue.vestSet"])).toEqual({ name: "a", "venue.name": "b" })
  expect(withoutErrorsOf(errors, ["name"])).toEqual({ "venue.name": "b", "venue.vestSet": "c", "venue.vestSet.0.hex": "d" })
})

test.each([
  ["1", 1],
  ["4", 4],
  [null, null],
  ["", null],
  ["0", null],
  ["5", null],
  ["2.0", null],
  ["abc", null],
])("readStep reads %j as %j", (value, step) => {
  expect(readStep(value)).toBe(step)
})
