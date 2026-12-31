import { useId, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { updateMeRequestSchema } from "@meujogo/shared"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { fieldErrorsOf } from "../../lib/api-client"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { InviteFrame } from "./invite-frame"
import { useSaveAccountName } from "./invite-queries"
import { sendErrorText } from "./send-error-text"

type AccountNameFormProps = { accountId: string; groupName: string; onBack: () => void }

/** For an account without a name, before anything else. */
export function AccountNameForm({ accountId, groupName, onBack }: AccountNameFormProps) {
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const saving = useSaveAccountName(accountId)
  const [name, setName] = useState("")
  const [typedError, setTypedError] = useState<string>()
  const refused = fieldErrorsOf(saving.error).name
  const fieldError = typedError ?? refused

  function submit(event: FormEvent) {
    event.preventDefault()
    if (saving.isPending) return
    const parsed = updateMeRequestSchema.safeParse({ name })
    flushSync(() => setTypedError(parsed.error?.issues[0]?.message))
    if (parsed.success) saving.mutate(name)
    else formRef.current?.querySelector("input")?.focus()
  }

  return (
    <InviteFrame
      title={groupName}
      subtitle="Convite"
      onBack={onBack}
      footer={
        <ActionBar>
          {saving.error && !refused ? <ErrorMessage>{sendErrorText(saving.error)}</ErrorMessage> : null}
          <SaveButton type="submit" form={formId} isSaving={saving.isPending}>
            Continuar
          </SaveButton>
        </ActionBar>
      }
    >
      <form ref={formRef} id={formId} noValidate onSubmit={submit}>
        <Panel>
          <TextField
            label="Como te chamam?"
            aria-required="true"
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="next"
            value={name}
            onChange={(typed) => {
              setName(typed)
              setTypedError(undefined)
              saving.reset()
            }}
            error={fieldError}
            readOnly={saving.isPending}
          />
        </Panel>
      </form>
    </InviteFrame>
  )
}
