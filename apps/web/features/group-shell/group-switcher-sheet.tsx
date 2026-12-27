"use client"

import type { GroupSummary } from "@meujogo/shared"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Icon } from "@meujogo/ui/components/icon"
import { GroupSwitcher } from "@meujogo/ui/components/mj/group-switcher"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { iconPath } from "@meujogo/ui/icons"
import { crestColors } from "./crest-colors"
import { ROLE_LABELS } from "./roles"
import { tabPath, type TabId } from "./tabs"

type GroupSwitcherSheetProps = {
  groups: GroupSummary[]
  currentSlug?: string
  /** The tab to open in the chosen group. */
  tab: TabId
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function GroupSwitcherSheet({ groups, currentSlug, tab, open, onOpenChange }: GroupSwitcherSheetProps) {
  const router = useRouter()

  function choose(slug: string) {
    onOpenChange(false)
    if (slug !== currentSlug) router.push(tabPath(slug, tab))
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[80svh] w-full max-w-2xl">
        <SheetHeader>
          <SheetTitle>Seus grupos</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto">
          <GroupSwitcher
            groups={groups.map((group) => ({
              id: group.slug,
              name: group.name,
              role: ROLE_LABELS[group.role],
              emblem: group.emblemUrl ?? undefined,
              ...crestColors(group.accentColor),
            }))}
            current={currentSlug}
            onSelect={choose}
          />
        </div>
        <div className="px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <Link
            href="/new-group"
            onClick={() => onOpenChange(false)}
            className={buttonVariants({ variant: "secondary", className: "w-full" })}
          >
            <Icon path={iconPath("add")} />
            Criar grupo
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  )
}
