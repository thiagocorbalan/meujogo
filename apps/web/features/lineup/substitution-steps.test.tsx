import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SubstitutionSteps, type ChangeType } from "./substitution-steps"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const personOf = (name: string) => ({ id: name, name, fullName: name, initials: name.slice(0, 1) })

function save(types: ChangeType[]) {
  const onSubmit = vi.fn()
  render(
    <Sheet open>
      <SheetContent>
        <SubstitutionSteps
          draft={{ outPlayerId: "Ana", inPlayerId: "Gil", reason: "none", type: "temporary" }}
          onDraft={vi.fn()}
          leaving={[{ title: "Time Amarelo", players: [personOf("Ana")] }]}
          isInGoal={() => false}
          enteringFor={() => [{ title: "Na fila", players: [personOf("Gil")] }]}
          typesFor={() => types}
          isSaving={false}
          onSubmit={onSubmit}
        />
      </SheetContent>
    </Sheet>
  )
  vi.advanceTimersByTime(500)
  fireEvent.click(screen.getByRole("button", { name: "Substituir" }))
  return onSubmit
}

test("a change that can be neither for the match nor for good is not chosen for the person", () => {
  expect(save([])).not.toHaveBeenCalled()
})

test("the only type that there is goes in the place of the usual one", () => {
  expect(save(["permanent"])).toHaveBeenCalledWith(expect.objectContaining({ type: "permanent" }))
})
