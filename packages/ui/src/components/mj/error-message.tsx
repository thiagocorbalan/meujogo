import { Icon } from "@meujogo/ui/components/icon"
import { FieldError } from "@meujogo/ui/components/ui/field"
import { iconPath } from "@meujogo/ui/icons"

/** Erro em rosa-tinta com ícone: de um campo, ligado a ele pelo `id`, ou da tela. */
function ErrorMessage({ id, children }: { id?: string; children: string }) {
  return (
    <FieldError id={id} className="flex items-start gap-1.5">
      <Icon path={iconPath("error")} className="mt-px size-[18px]" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </FieldError>
  )
}

export { ErrorMessage }
