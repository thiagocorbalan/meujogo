import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { fieldErrorsOf } from "../../lib/api-client"
import { failureReason, SaveFailure } from "../courts/save-failure"

/** The reason of a refused field, when there is one, says more than the message of the whole answer. */
export function SetupFailure({ error }: { error: Error }) {
  const reason = fieldReasonOf(error)
  return reason ? <ErrorMessage>{reason}</ErrorMessage> : <SaveFailure error={error} />
}

/** The same, for a notice. */
export function setupFailureText(error: Error): string {
  return fieldReasonOf(error) ?? failureReason(error)
}

function fieldReasonOf(error: Error): string | undefined {
  return Object.values(fieldErrorsOf(error))[0]
}
