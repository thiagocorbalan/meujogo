import { Icon } from "@meujogo/ui/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { iconPath } from "@meujogo/ui/icons"
import { SaveButton } from "../forms/save-button"

type StaleNoticeProps = { isRetrying: boolean; onRetry: () => void }

/** Over what was read before, when reading it again failed. */
export function StaleNotice({ isRetrying, onRetry }: StaleNoticeProps) {
  return (
    <Alert role="status">
      <Icon path={iconPath("info")} />
      <AlertTitle>Não deu para atualizar.</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        O que está aqui é da última vez que a tela carregou.
        <SaveButton variant="secondary" size="sm" isSaving={isRetrying} onClick={onRetry}>
          Tentar de novo
        </SaveButton>
      </AlertDescription>
    </Alert>
  )
}
