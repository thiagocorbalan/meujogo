import { describe, expect, it } from "vitest"
import type { z } from "zod"
import { MAX_PAUSES } from "./played-seconds.ts"
import {
  changeGoalkeeperRequestSchema,
  substituteBetweenMatchesRequestSchema,
  substituteInMatchRequestSchema,
} from "./substitutions.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "a")}`

const SEEN = { playedS: 60, seenPauses: [idOf(9)] }
const exchange = {
  outPlayerId: idOf(1),
  inPlayerId: idOf(2),
  reason: "fatigue",
}
const inMatch = {
  ...exchange,
  ...SEEN,
  clientEventId: idOf(3),
  type: "temporary",
}
const injury = {
  ...inMatch,
  inPlayerId: undefined,
  reason: "injury",
  type: "permanent",
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("substituteInMatchRequestSchema", () => {
  it.each([
    inMatch,
    { ...inMatch, type: "permanent", reason: "none" },
    injury,
    { ...injury, inPlayerId: idOf(2) },
  ])("accepts %j", (request) => {
    expect(substituteInMatchRequestSchema.parse(request)).toEqual(request)
  })

  it.each([
    [{ inPlayerId: undefined }, "inPlayerId", "Escolha quem entra."],
    [
      { inPlayerId: idOf(1).toUpperCase() },
      "inPlayerId",
      "Este jogador está repetido.",
    ],
    [{ reason: "injury" }, "type", "Quem se machuca não volta nesta partida."],
    [{ reason: "bored" }, "reason", "Escolha o motivo."],
    [{ type: undefined }, "type", "Escolha se a troca é só desta partida."],
    [{ outPlayerId: "1" }, "outPlayerId", "Jogador inválido."],
    [{ clientEventId: "1" }, "clientEventId", "Lance inválido."],
    [{ playedS: -1 }, "playedS", "Tempo de jogo inválido."],
    [
      { seenPauses: Array(MAX_PAUSES + 1).fill(idOf(9)) },
      "seenPauses",
      "Pausa inválida.",
    ],
  ])("refuses %j", (change, path, text) => {
    expect(
      issuesOf(substituteInMatchRequestSchema, { ...inMatch, ...change })
    ).toEqual([[path, text]])
  })
})

describe("substituteBetweenMatchesRequestSchema", () => {
  const teamId = idOf(7)

  it.each([teamId, null])("needs the team that who leaves has (%s)", (team) => {
    const request = { ...exchange, teamId: team }
    expect(
      substituteBetweenMatchesRequestSchema.parse({ ...inMatch, ...request })
    ).toEqual(request)
    expect(issuesOf(substituteBetweenMatchesRequestSchema, exchange)).toEqual([
      ["teamId", "Time inválido."],
    ])
  })

  it("needs who enters, but in an injury", () => {
    const { outPlayerId } = exchange
    const without = { outPlayerId, teamId, reason: "none" }
    expect(issuesOf(substituteBetweenMatchesRequestSchema, without)).toEqual([
      ["inPlayerId", "Escolha quem entra."],
    ])
    const hurt = { outPlayerId, teamId, reason: "injury" }
    expect(substituteBetweenMatchesRequestSchema.parse(hurt)).toEqual(hurt)
  })
})

describe("changeGoalkeeperRequestSchema", () => {
  const change = {
    clientEventId: idOf(3),
    slot: { side: "a" },
    outPlayerId: idOf(1),
    inPlayerId: idOf(2),
  }
  const playing = { ...change, match: { id: idOf(4), ...SEEN } }
  const between = {
    ...change,
    nextMatch: { teamAId: idOf(5), teamBId: idOf(6) },
  }

  it.each([
    playing,
    between,
    { ...playing, replacementPlayerId: idOf(1) },
    { ...between, outPlayerId: undefined, slot: { teamId: idOf(5) } },
  ])("accepts %j", (request) => {
    expect(changeGoalkeeperRequestSchema.parse(request)).toEqual(request)
  })

  it.each([
    [{ match: undefined }, "match", "Partida inválida."],
    [{ nextMatch: between.nextMatch }, "match", "Partida inválida."],
    [{ match: { id: idOf(4) } }, "match.playedS", "Tempo de jogo inválido."],
    [{ inPlayerId: idOf(1) }, "inPlayerId", "Este jogador está repetido."],
    [
      { replacementPlayerId: idOf(2) },
      "replacementPlayerId",
      "Este jogador está repetido.",
    ],
    [{ slot: {} }, "slot", "Escolha um lado ou um time."],
  ])("refuses %j", (wrong, path, text) => {
    expect(
      issuesOf(changeGoalkeeperRequestSchema, { ...playing, ...wrong })
    ).toContainEqual([path, text])
  })

  it("refuses a match of a team against itself", () => {
    const nextMatch = { teamAId: idOf(5), teamBId: idOf(5) }
    expect(
      issuesOf(changeGoalkeeperRequestSchema, { ...between, nextMatch })
    ).toEqual([["nextMatch.teamBId", "Escolha dois times diferentes."]])
  })
})
