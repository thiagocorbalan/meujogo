import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { MyAnswer } from "./my-answer"
import { attendancePlayerOf } from "./test-support"

afterEach(cleanup)

test("of the three answers, only going is the white pill, and the other two look the same", () => {
  render(
    <MyAnswer
      player={attendancePlayerOf({ isMe: true })}
      answers={["going", "not_going", "injured"]}
      isTooLate={false}
      isSaving={false}
      onAnswer={vi.fn()}
    />
  )
  const [going, notGoing, injured] = ["Vou jogar", "Não vou", "Estou lesionado"].map(
    (name) => screen.getByRole("button", { name }).classList
  )

  expect([going, notGoing, injured].map((one) => one?.contains("bg-white"))).toEqual([true, false, false])
  expect([...injured!]).toEqual([...notGoing!])
})
