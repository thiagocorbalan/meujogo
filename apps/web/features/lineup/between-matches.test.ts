import type { AttendancePlayer } from "@meujogo/shared"
import type { PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { expect, test } from "vitest"
import { attendancePlayerOf, goalsOf, sessionTeamsOf } from "../sessions/test-support"
import { nextGoalSections, nextLineSections } from "./between-matches"
import { squadOf } from "./squad"

const teams = sessionTeamsOf([], [], [])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const personOf = (name: string, fields: Partial<AttendancePlayer> = {}) =>
  attendancePlayerOf({ name, status: "confirmed", ...fields })

const ana = personOf("Ana", { teamId: yellow })
const caio = personOf("Caio", { teamId: red })
const duda = personOf("Duda", { teamId: black })
const gil = personOf("Gil", { status: "queued", queuePosition: 1 })
const kim = personOf("Kim", { position: "goalkeeper" })
const rey = personOf("Rey", { position: "goalkeeper" })
const goal = { key: "a", name: "lado esquerdo", label: "Lado esquerdo", slot: { side: "a" as const } }

/** The red defends the side A against the black. */
function nightWith(goals: Partial<ReturnType<typeof goalsOf>>, players = [ana, caio, duda, gil, kim, rey]) {
  const squad = squadOf({ goalkeeperMode: "fixed", players }, { reservedGoalkeeperIds: [] })
  return { pair: { teamAId: red, teamBId: black }, goals: goalsOf(goals), squad, players, teams }
}
const inGoal = (player: AttendancePlayer, isImprovised = false) => ({ slot: goal.slot, player, replacement: null, isImprovised })
const namesOf = (sections: PickerSection[] | null) =>
  sections && Object.fromEntries(sections.map(({ title, players }) => [title, players.map(({ name }) => name)]))

test("to the goal go the free goalkeepers, who waits and the line of the team that defends it", () => {
  const night = nightWith({ goalkeepers: [inGoal(kim)], availableGoalkeepers: [rey] })

  expect(namesOf(nextGoalSections(night, { ...goal, keeper: { id: kim.id, name: "Kim" } }))).toEqual({
    Goleiros: ["Rey"],
    "Times esperando": ["Ana"],
    Linha: ["Caio"],
  })
})

test("who is in the goal already does not go to it", () => {
  const night = nightWith({ goalkeepers: [inGoal(ana, true)] })

  expect(namesOf(nextGoalSections(night, { ...goal, keeper: { id: ana.id, name: "Ana" } }))).toMatchObject({
    "Times esperando": [],
    Linha: ["Caio"],
  })
})

test("only who leaves the line has the place taken, by the queue or by who waits", () => {
  const night = nightWith({ availableGoalkeepers: [kim, rey] })

  expect(namesOf(nextLineSections(night, goal, caio.id))).toEqual({ "Na fila": ["Gil"], "Times esperando": ["Ana"] })
  expect(nextLineSections(night, goal, ana.id)).toBeNull()
  expect(nextLineSections(night, goal, kim.id)).toBeNull()
})

test("who left the group goes neither to the goal nor to the line", () => {
  const gone = { ...ana, isActive: false }
  const night = nightWith({}, [gone, caio, duda, gil])

  expect(namesOf(nextGoalSections(night, goal))).toMatchObject({ "Times esperando": [] })
  expect(namesOf(nextLineSections(night, goal, caio.id))).toEqual({ "Na fila": ["Gil"], "Times esperando": [] })
})
