import { Icon } from "@meujogo/ui/components/icon"
import { FieldError } from "@meujogo/ui/components/ui/field"
import { iconPath } from "@meujogo/ui/icons"

export function ErrorMessage({ id, children }: { id?: string; children: string }) {
  return (
    <FieldError id={id} className="flex items-start gap-1.5">
      <Icon path={iconPath("error")} className="mt-px size-[18px]" />
      <span>{children}</span>
    </FieldError>
  )
}
