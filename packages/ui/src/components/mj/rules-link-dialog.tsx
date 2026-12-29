"use client"

import * as React from "react"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Button } from "@meujogo/ui/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@meujogo/ui/components/ui/dialog"
import { readAddress } from "@meujogo/ui/lib/rules-commands"

type LinkQuestion = {
  address: string
  hasLink: boolean
  /** Sem seleção, o link precisa de um texto. */
  asksText: boolean
}

type RulesLinkDialogProps = {
  open: boolean
  question: LinkQuestion | null
  onClose: () => void
  onApply: (href: string, text: string) => void
  onRemove: () => void
  returnFocusTo: () => HTMLElement | null
}

function RulesLinkDialog({ open, question, onClose, onApply, onRemove, returnFocusTo }: RulesLinkDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => (isOpen ? undefined : onClose())}>
      <DialogContent finalFocus={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{question?.hasLink ? "Editar link" : "Colocar link"}</DialogTitle>
        </DialogHeader>
        {question ? <LinkForm question={question} onClose={onClose} onApply={onApply} onRemove={onRemove} /> : null}
      </DialogContent>
    </Dialog>
  )
}

type LinkFormProps = Pick<RulesLinkDialogProps, "onClose" | "onApply" | "onRemove"> & { question: LinkQuestion }

function LinkForm({ question, onClose, onApply, onRemove }: LinkFormProps) {
  const [address, setAddress] = React.useState(question.address)
  const [text, setText] = React.useState("")
  const [isRefused, setIsRefused] = React.useState(false)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    // The dialog can be inside a form of the screen, and React sends the event there too.
    event.stopPropagation()
    const href = readAddress(address)
    if (!href) {
      setIsRefused(true)
      return
    }
    onApply(href, text.trim() || address.trim())
    onClose()
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label="Endereço"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://"
        value={address}
        onChange={(value) => {
          setAddress(value)
          setIsRefused(false)
        }}
        error={isRefused ? "Use o endereço de um site ou um e-mail." : undefined}
      />
      {question.asksText ? <TextField label="Texto do link" value={text} onChange={setText} /> : null}
      <DialogFooter>
        {question.hasLink ? (
          <Button
            variant="destructive"
            onClick={() => {
              onRemove()
              onClose()
            }}
          >
            Tirar link
          </Button>
        ) : null}
        <Button type="submit">Aplicar</Button>
      </DialogFooter>
    </form>
  )
}

export { RulesLinkDialog }
export type { LinkQuestion }
