import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { fieldErrorsOf } from "../../lib/api-client"
import { SaveFailure } from "../courts/save-failure"

/** The reason of a refused field, when there is one, says more than the message of the whole answer. */
export function SetupFailure({ error }: { error: Error }) {
  const [reason] = Object.values(fieldErrorsOf(error))
  return reason ? <ErrorMessage>{reason}</ErrorMessage> : <SaveFailure error={error} />
}
