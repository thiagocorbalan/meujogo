import { useEffect, useRef, type ReactNode } from "react"
import { SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"

type SheetStepProps = { title: string; description?: string; children: ReactNode }

/** One question of a sheet. Its title takes the focus when it follows another step. */
export function SheetStep({ title, description, children }: SheetStepProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    // The row that led here left with the last step.
    if (document.activeElement === document.body) titleRef.current?.focus()
  }, [])

  return (
    <>
      <SheetHeader className="pr-14">
        <SheetTitle ref={titleRef} tabIndex={-1} className="wrap-anywhere outline-none">
          {title}
        </SheetTitle>
        {description ? <SheetDescription className="wrap-anywhere">{description}</SheetDescription> : null}
      </SheetHeader>
      {/* What is too long scrolls here: a list with its overflow hidden would shrink to nothing instead. */}
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto *:shrink-0 px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </>
  )
}
