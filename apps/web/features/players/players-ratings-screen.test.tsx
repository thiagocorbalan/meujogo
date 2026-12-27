import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import type * as Rating from "@meujogo/ui/components/mj/attribute-rating"
import { afterEach, expect, test, vi } from "vitest"
import { PlayersRatingsScreen } from "./players-ratings-screen"
import { PLAYERS_PATH, playerOf, renderInGroup, SLUG, stubApi } from "./test-support"

const drawn = vi.hoisted(() => vi.fn())

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG }),
  useRouter: () => ({}),
  useSelectedLayoutSegments: () => ["manage", "players", "ratings"],
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))
vi.mock("@meujogo/ui/components/mj/attribute-rating", async (importOriginal) => {
  const { AttributeRating, ...rest } = await importOriginal<typeof Rating>()
  return {
    ...rest,
    AttributeRating: (props: Rating.AttributeRatingProps) => {
      drawn(props.subject)
      return <AttributeRating {...props} />
    },
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test("draws only the row that was touched", async () => {
  const players = [playerOf({ name: "Dudu" }), playerOf({ name: "Igor" }), playerOf({ name: "Sandro" })]
  stubApi({ [`GET ${PLAYERS_PATH}/attributes`]: () => Response.json({ players }) })
  renderInGroup(<PlayersRatingsScreen />, "owner")
  const igor = within(await screen.findByRole("group", { name: "Atributos de Igor" }))
  drawn.mockClear()

  fireEvent.click(igor.getByRole("button", { name: "Alta" }))
  fireEvent.click(igor.getByRole("button", { name: "Alta" }))

  expect(new Set(drawn.mock.calls.flat())).toEqual(new Set(["Igor"]))
})
