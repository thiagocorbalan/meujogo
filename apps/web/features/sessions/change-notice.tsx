import { Icon } from "@meujogo/ui/components/icon"
import { Alert, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { iconPath } from "@meujogo/ui/icons"
import { CHECK_AGAIN_TEXT } from "./next-match-texts"

/** What another device changed while the person was deciding. */
export function ChangeNotice({ changes }: { changes: readonly string[] }) {
  if (changes.length === 0) return null
  return (
    <Alert className="shrink-0">
      <Icon path={iconPath("warning")} />
      <AlertTitle className="wrap-anywhere">{[...changes, CHECK_AGAIN_TEXT].join(" ")}</AlertTitle>
    </Alert>
  )
}
