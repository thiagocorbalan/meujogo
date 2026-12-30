import { useRef, useState } from "react"
import type { AttendancePlayer, MyAnswer as Answer, MyAttendance } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { HeroAction } from "@meujogo/ui/components/mj/hero"
import { iconPath } from "@meujogo/ui/icons"

type MyAnswerProps = {
  player: AttendancePlayer
  /** What the API takes from the player now. */
  answers: MyAttendance["answers"]
  /** Said to who is not going and cannot change it alone any more. */
  isTooLate: boolean
  isSaving: boolean
  onAnswer: (answer: Answer) => void
}

/** The answer of the reader, inside the hero. */
export function MyAnswer({ player, answers, isTooLate, isSaving, onAnswer }: MyAnswerProps) {
  const [isChanging, setIsChanging] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const { status } = player
  const can = (answer: Answer) => answers.includes(answer) && !(isTooLate && answer === "going")
  const canChange = can(status === "declined" ? "going" : "not_going")
  const isAsking = canChange && (status === null || isChanging)

  /** The button that was tapped leaves the screen, and would take the focus with it. */
  function show(isChangingNow: boolean) {
    setIsChanging(isChangingNow)
    boxRef.current?.focus({ preventScroll: true })
  }

  function choose(answer: Answer) {
    show(false)
    // The other one is what the player had already answered.
    if (can(answer)) onAnswer(answer)
  }

  if (status === null && !isAsking) return null
  return (
    <div
      ref={boxRef}
      role="group"
      aria-label="Sua presença"
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      {isAsking ? (
        <Question canBeInjured={can("injured")} onChoose={choose} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-base font-bold">{statusText(player)}</p>
            {canChange ? (
              <HeroAction variant="outline" disabled={isSaving} onClick={() => show(true)}>
                Mudar
              </HeroAction>
            ) : null}
          </div>
          {isTooLate ? (
            <p className="text-sm text-white/90">Falta pouco para o jogo. Fale com quem organiza.</p>
          ) : null}
          {can("recovered") ? (
            <HeroAction className="flex-none" disabled={isSaving} onClick={() => choose("recovered")}>
              Já posso jogar
            </HeroAction>
          ) : null}
        </>
      )}
    </div>
  )
}

function Question({ canBeInjured, onChoose }: { canBeInjured: boolean; onChoose: (answer: Answer) => void }) {
  return (
    <>
      <p className="text-base font-bold">Você vai?</p>
      <div className="flex flex-wrap items-center gap-2 *:whitespace-nowrap max-[359px]:*:px-4">
        <HeroAction onClick={() => onChoose("going")}>
          <Icon path={iconPath("check")} />
          Vou jogar
        </HeroAction>
        <HeroAction variant="outline" onClick={() => onChoose("not_going")}>
          Não vou
        </HeroAction>
      </div>
      {canBeInjured ? (
        <HeroAction variant="text" className="self-start" onClick={() => onChoose("injured")}>
          <Icon path={iconPath("injured")} />
          Estou lesionado
        </HeroAction>
      ) : null}
    </>
  )
}

function statusText({ status, queuePosition }: AttendancePlayer): string {
  if (status === "queued") return queuePosition === null ? "Você está na fila" : `Você é o ${String(queuePosition)}º na fila`
  if (status === "injured") return "Você está lesionado"
  return status === "declined" ? "Você não vai" : "Você vai jogar"
}
