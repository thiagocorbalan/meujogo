import { useRef, useState } from "react"
import type { DayRanking, Session, SessionResult } from "@meujogo/shared"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@meujogo/ui/components/ui/dialog"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { Textarea } from "@meujogo/ui/components/ui/textarea"
import { iconPath } from "@meujogo/ui/icons"
import { resultText } from "./result-text"
import { sessionPath } from "./session-paths"

type ShareResultProps = { slug: string; session: Session; result: SessionResult; ranking: DayRanking }

/** For the top of the result. The text has what is on the screen, so it needs no connection. */
export function ShareResult({ slug, session, result, ranking }: ShareResultProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const isSendingRef = useRef(false)
  const [text, setText] = useState("")
  const [isTextOpen, setIsTextOpen] = useState(false)

  async function share() {
    if (isSendingRef.current) return
    isSendingRef.current = true
    const url = window.location.origin + sessionPath(slug, session.id)
    const current = resultText({ session, result, ranking, url })
    const outcome = await send(current)
    isSendingRef.current = false
    if (outcome === "copied") toast.success("Resultado copiado.")
    if (outcome === "not_sent") {
      setText(current)
      setIsTextOpen(true)
    }
  }

  return (
    <>
      <HeaderButton
        ref={buttonRef}
        tone="immersive"
        icon={iconPath("share")}
        label="Compartilhar"
        onClick={() => void share()}
      />
      <Dialog open={isTextOpen} onOpenChange={setIsTextOpen}>
        <DialogContent initialFocus={textRef} finalFocus={buttonRef}>
          <DialogHeader className="pr-10">
            <DialogTitle>Copie o resultado</DialogTitle>
            <DialogDescription>Selecione o texto e cole no grupo.</DialogDescription>
          </DialogHeader>
          <Textarea
            ref={textRef}
            readOnly
            aria-label="Resultado da sessão"
            value={text}
            onFocus={({ currentTarget }) => currentTarget.select()}
            className="max-h-[50dvh] wrap-anywhere"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

type Outcome = "shared" | "canceled" | "copied" | "not_sent"

async function send(text: string): Promise<Outcome> {
  if (typeof navigator.share === "function") {
    try {
      // The browser only takes it during the tap, so nothing can be waited for before.
      await navigator.share({ text })
      return "shared"
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "canceled"
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return "copied"
  } catch {
    return "not_sent"
  }
}
