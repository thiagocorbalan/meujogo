import type { AttendancePlayer } from "@meujogo/shared"
import { expect, test } from "vitest"
import { attendancePlayerOf, sessionTeamsOf } from "../sessions/test-support"
import { squadOf } from "./squad"
import { enteringSections } from "./who-comes-in"

const teams = sessionTeamsOf([], [], [])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const personOf = (name: string, fields: Partial<AttendancePlayer> = {}) =>
  attendancePlayerOf({ name, status: "confirmed", ...fields })

const ana = personOf("Ana", { teamId: yellow })
const caio = personOf("Caio", { teamId: red })
const eva = personOf("Eva", { teamId: black })
const gil = personOf("Gil", { status: "queued", queuePosition: 2 })
const hugo = personOf("Hugo", { status: "queued", queuePosition: 1 })
const ivo = personOf("Ivo", { status: null })
const kim = personOf("Kim", { position: "goalkeeper" })
const rey = personOf("Rey", { position: "goalkeeper" })
const everybody = [ana, caio, eva, gil, hugo, ivo, kim, rey]

type Options = { field?: { teamAId: string; teamBId: string } | null; isOut?: (player: AttendancePlayer) => boolean }

/** The names of each section that has somebody, with what is told of each one. */
function sectionsOf(players: AttendancePlayer[], { field = null, isOut = () => true }: Options = {}) {
  const squad = squadOf({ goalkeeperMode: "fixed", players }, { reservedGoalkeeperIds: [rey.id] })
  const sections = enteringSections({ squad, players, teams, field }, isOut)
  return Object.fromEntries(
    sections
      .filter((section) => section.players.length > 0)
      .map((section) => [section.title, section.players.map(({ name, meta }) => [name, meta].filter(Boolean).join(", "))])
  )
}

test("who comes in is by where they are: the teams that play, the queue in order, the teams that wait and the group", () => {
  expect(sectionsOf(everybody, { field: { teamAId: yellow, teamBId: red } })).toEqual({
    "Do time": ["Ana", "Caio"],
    "Na fila": ["Hugo", "Gil"],
    "Times esperando": ["Eva, Time Preto"],
    "Do grupo": ["Ivo"],
    Goleiros: ["Kim, Para pôr no gol, use Trocar goleiro"],
  })
})

test("between two matches every team waits, but the one that is left out", () => {
  const sections = sectionsOf(everybody, { isOut: ({ teamId }) => teamId !== red })

  expect(sections["Times esperando"]).toEqual(["Ana, Time Amarelo", "Eva, Time Preto"])
  expect(sections).not.toHaveProperty("Do time")
})

test("who left the group comes in from nowhere, whatever place they still have", () => {
  const gone = [gil, eva, ivo, kim].map((player) => ({ ...player, isActive: false }))

  expect(sectionsOf([...gone, hugo])).toEqual({ "Na fila": ["Hugo"] })
})
