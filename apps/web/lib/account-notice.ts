import { toast } from "@meujogo/ui/components/ui/sonner"
import { ACCOUNT_CHANGED_TEXT } from "./account-errors"

/** Always the same, so that who is told twice of one change sees a single notice. */
const NOTICE_ID = "account-changed"

/** Whoever reads it can be the next account, so `unsaved` names nobody and nothing that was filled in. */
export function warnAccountChanged(unsaved: string): void {
  toast.error(`${ACCOUNT_CHANGED_TEXT} ${unsaved}`, { id: NOTICE_ID })
}

/** For a write that is on its way, and nobody knows yet whether it will be saved. One that was not sent tells more. */
export function warnAccountChangedMidWrite(): void {
  const isAlreadyTold = toast.getToasts().some(({ id }) => id === NOTICE_ID)
  if (!isAlreadyTold) toast.error(ACCOUNT_CHANGED_TEXT, { id: NOTICE_ID })
}

/** The notices on the screen were for the previous account, except the one that tells why it is gone. */
export function dismissNoticesOfOthers(): void {
  for (const { id } of toast.getToasts()) {
    if (id !== NOTICE_ID) toast.dismiss(id)
  }
}
