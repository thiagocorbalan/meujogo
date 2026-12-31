import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { NO_EXCHANGE, SubstitutionSteps, type ChangeType, type ExchangeDraft } from "./substitution-steps"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const personOf = (name: string) => ({ id: name, name, fullName: name, initials: name.slice(0, 1) })

function open(draft: ExchangeDraft, types: ChangeType[] = []) {
  const onSubmit = vi.fn()
  render(
    <Sheet open>
      <SheetContent>
        <SubstitutionSteps
          draft={draft}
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
  return onSubmit
}

function save(types: ChangeType[]) {
  const onSubmit = open({ outPlayerId: "Ana", inPlayerId: "Gil", reason: "none", type: "temporary" }, types)
  vi.advanceTimersByTime(500)
  fireEvent.click(screen.getByRole("button", { name: "Substituir" }))
  return onSubmit
}

test("who comes in can be searched for", () => {
  open({ ...NO_EXCHANGE, outPlayerId: "Ana" })

  expect(screen.getByRole("heading", { name: "Quem entra?" })).toBeDefined()
  expect(screen.getByRole("searchbox")).toBeDefined()
})

test("a change that can be neither for the match nor for good is not chosen for the person", () => {
  expect(save([])).not.toHaveBeenCalled()
})

test("the only type that there is goes in the place of the usual one", () => {
  expect(save(["permanent"])).toHaveBeenCalledWith(expect.objectContaining({ type: "permanent" }))
})
