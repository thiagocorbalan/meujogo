import { cleanup, render, screen } from "@testing-library/react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { afterEach, expect, test, vi } from "vitest"
import { GoalkeeperSteps } from "./goalkeeper-steps"

afterEach(cleanup)

const personOf = (name: string) => ({ id: name, name, fullName: name, initials: name.slice(0, 1) })

test("who is told to leave is not offered to go in, even with somebody else in the goal by now", () => {
  const goal = { key: "a", name: "lado esquerdo", label: "Lado esquerdo", slot: { side: "a" as const }, keeper: { id: "Rey", name: "Rey" } }
  render(
    <Sheet open>
      <SheetContent>
        <GoalkeeperSteps
          draft={{ goalKey: "a", keeper: { id: "Kim", name: "Kim" } }}
          onDraft={vi.fn()}
          goals={[goal]}
          candidatesFor={() => [{ title: "Goleiros", players: [personOf("Kim"), personOf("Gil")] }]}
          replacementsFor={() => null}
          canPlayShort={false}
          isSaving={false}
          onSubmit={vi.fn()}
        />
      </SheetContent>
    </Sheet>
  )

  expect(screen.getByText("Sai Kim")).toBeDefined()
  expect(screen.getByRole("button", { name: /Gil$/ })).toBeDefined()
  expect(screen.queryByRole("button", { name: /Kim$/ })).toBeNull()
})

test("the line that is full by now is no longer asked about", () => {
  render(
    <Sheet open>
      <SheetContent>
        <GoalkeeperSteps
          draft={{ goalKey: "a", inPlayerId: "Gil" }}
          onDraft={vi.fn()}
          goals={[{ key: "a", name: "lado esquerdo", label: "Lado esquerdo", slot: { side: "a" } }]}
          candidatesFor={() => [{ title: "Goleiros", players: [personOf("Gil")] }]}
          replacementsFor={() => null}
          canPlayShort
          isSaving={false}
          onSubmit={vi.fn()}
        />
      </SheetContent>
    </Sheet>
  )

  expect(screen.getByRole("heading", { name: "Quem vai para o gol?" })).toBeDefined()
})
