import type { NextMatch, SessionTeam } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { changesBetween, changesWhileForming, emptyGoalsOf, pairOf, rotationChanges, withTeam, type Gap } from "./next-match-view"
import { identityOf, nextMatchOf, playedMatchOf, sessionOf, sessionTeamsOf } from "./test-support"

const [ana, bia, caio, duda] = [identityOf("Ana"), identityOf("Bia"), identityOf("Caio"), identityOf("Duda")]
const teams = sessionTeamsOf([ana], [bia], [caio]) as [SessionTeam, SessionTeam, SessionTeam]
const [yellow, red, black] = teams
const session = sessionOf({ status: "in_progress", teams, matches: [playedMatchOf()] })
const suggested = { teamAId: red.id, teamBId: black.id }

const gapOf = (next: Partial<NextMatch> = {}, now: SessionTeam[] = teams): Gap => ({
  session: { ...session, teams: now },
  next: nextMatchOf(next),
})

describe("the two teams that would play", () => {
  test("are the suggested ones, until others are chosen", () => {
    const next = nextMatchOf()
    const chosen = { teamAId: yellow.id, teamBId: black.id }

    expect(pairOf(next, null)).toEqual(suggested)
    expect(pairOf(next, chosen)).toEqual(chosen)
    expect(pairOf(next, { ...chosen, teamAId: "gone" })).toEqual(suggested)
  })

  test("are never the same: the one of the other side trades places", () => {
    expect(withTeam(suggested, "a", yellow.id)).toEqual({ teamAId: yellow.id, teamBId: black.id })
    expect(withTeam(suggested, "a", black.id)).toEqual({ teamAId: black.id, teamBId: red.id })
    expect(withTeam(suggested, "b", red.id)).toEqual({ teamAId: black.id, teamBId: red.id })
  })
})

test("the empty goals are the ones of the chosen teams, by the side or by the team", () => {
  const namesOf = (missingGoalkeeperSlots: NextMatch["missingGoalkeeperSlots"], pair = suggested) =>
    emptyGoalsOf(session, nextMatchOf({ missingGoalkeeperSlots }).goals, pair).map(({ team }) => team.colorName)

  expect(namesOf([{ side: "b" }, { side: "a" }])).toEqual(["Vermelho", "Preto"])
  expect(namesOf([{ side: "b" }], { teamAId: black.id, teamBId: yellow.id })).toEqual(["Amarelo"])
  expect(namesOf([{ teamId: yellow.id }, { teamId: black.id }])).toEqual(["Preto"])
})

describe("what another device changed", () => {
  const rotation = { team: red, canChangeTeam: false, entering: [duda], leavingCount: 1, canLeave: [bia] }

  test("is nothing when only the hour, or a team that waits, is another", () => {
    const later = gapOf({ serverNow: "2026-11-10T23:20:00.000Z" }, [{ ...yellow, players: [ana, duda] }, red, black])

    expect(changesBetween(gapOf(), later, null)).toEqual([])
  })

  test("while the person forms a team is the suggestion only when there was a choice of teams to play", () => {
    const now = gapOf({ suggestion: { teamA: yellow, teamB: black, reason: "loser_leaves" }, waitingTeams: [red] })
    const pair = gapOf({ suggestion: { teamA: yellow, teamB: red, reason: "same_teams" } }, [yellow, red])

    expect(changesWhileForming(gapOf(), now, null)).toEqual(["A sugestão mudou."])
    expect(changesWhileForming(pair, now, null)).toEqual([])
  })

  test("is the suggestion, also over the teams that the person chose", () => {
    const now = gapOf({ suggestion: { teamA: yellow, teamB: black, reason: "loser_leaves" }, waitingTeams: [red] })

    expect(changesBetween(gapOf(), now, null)).toEqual(["A sugestão mudou."])
    expect(changesBetween(gapOf(), now, { teamAId: black.id, teamBId: red.id })).toEqual([
      "A sugestão mudou.",
    ])
  })

  test("is who plays for one of the two, or its goal", () => {
    expect(changesBetween(gapOf(), gapOf({}, [yellow, red, { ...black, players: [caio, duda] }]), null)).toEqual([
      "O Time Preto mudou.",
    ])
    expect(changesBetween(gapOf(), gapOf({ missingGoalkeeperSlots: [{ side: "a" }] }), null)).toEqual([
      "O Time Vermelho mudou.",
    ])
  })

  test.each<[string, NextMatch["rotation"], string[]]>([
    ["the team that receives the queue", { ...rotation, team: black }, ["A fila agora entra no Time Preto."]],
    ["how many leave", { ...rotation, leavingCount: 2 }, ["Agora saem 2."]],
    ["who enters", { ...rotation, entering: [ana] }, ["Quem entra mudou."]],
    ["the rotation, already done", null, ["Já não falta escolher quem sai."]],
    ["nothing", rotation, []],
  ])("is, for who marked who leaves, %s", (_, now, expected) => {
    expect(rotationChanges(rotation, now)).toEqual(expected)
  })
})
