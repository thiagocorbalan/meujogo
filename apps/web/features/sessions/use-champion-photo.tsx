import { useRef, useState, type ReactNode } from "react"
import type { Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PhotoFrame, UnopenedPhoto } from "@meujogo/ui/components/mj/photo-frame"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@meujogo/ui/components/ui/dropdown-menu"
import { iconPath } from "@meujogo/ui/icons"
import { focusTitle } from "../navigation/focus-title"
import { ChampionPhotoSheet } from "./champion-photo-sheet"
import { DeleteChampionPhoto } from "./delete-champion-photo"

const SEND = "Enviar foto do campeão"

type ChampionPhotoOptions = {
  slug: string
  session: Session
  accountId: string
  url: string | null
  /** When `url` was last read. */
  readAt: number
  alt: string
  canManage: boolean
}

type ChampionPhotoParts = {
  /** The photo or, for who can send one, the row that asks for it. */
  shown: ReactNode
  menu: ReactNode
  /** Apart from what opens them, so that a refusal by role, which takes that away, can still be read. */
  forms: ReactNode
}

/** The photo of the champion, in the parts that go in different places of the result of a session. */
export function useChampionPhoto({ slug, session, accountId, url, readAt, alt, canManage }: ChampionPhotoOptions): ChampionPhotoParts {
  const menuRef = useRef<HTMLButtonElement>(null)
  const rowRef = useRef<HTMLButtonElement>(null)
  const placeRef = useRef<HTMLDivElement>(null)
  const opener = useRef<"menu" | "row" | "photo">("menu")
  const [open, setOpen] = useState<"send" | "delete" | null>(null)
  const write = { slug, sessionId: session.id, accountId, onClose: () => setOpen(null), finalFocus }

  function openFrom(from: "menu" | "row", form: "send" | "delete") {
    opener.current = from
    setOpen(form)
  }

  function finalFocus(): HTMLElement | false {
    // The row can have given its place to the photo.
    const row = opener.current === "row" ? rowRef.current : null
    const target = opener.current === "menu" ? menuRef.current : (row ?? placeRef.current)
    if (target) return target
    queueMicrotask(focusTitle)
    return false
  }

  function finishSending() {
    if (opener.current === "row") opener.current = "photo"
    setOpen(null)
  }

  /** The button that tried again goes away with the failure, and would take the focus with it. */
  function keepFocus() {
    if (placeRef.current?.contains(document.activeElement)) placeRef.current.focus({ preventScroll: true })
  }

  return {
    shown:
      url !== null || canManage ? (
        <div
          ref={placeRef}
          tabIndex={-1}
          className="rounded-xl outline-none not-has-[>:not([hidden])]:hidden focus-visible:ring-3 focus-visible:ring-ring"
        >
          <PhotoFrame
            source={url}
            readAt={readAt}
            onReopen={keepFocus}
            unopened={canManage ? (retry) => <UnopenedPhoto {...retry} /> : undefined}
            alt={alt}
            fallback={
              canManage ? (
                <ListGroup>
                  <ListRow
                    buttonRef={rowRef}
                    start={<Icon path={iconPath("photo")} className="size-5 text-ink" />}
                    title={SEND}
                    chevron
                    onClick={() => openFrom("row", "send")}
                  />
                </ListGroup>
              ) : null
            }
          />
        </div>
      ) : null,
    menu: canManage ? (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<HeaderButton ref={menuRef} tone="immersive" icon={iconPath("more-vertical")} label="Mais opções" />}
        />
        <DropdownMenuContent align="end" className="min-w-60">
          <DropdownMenuItem className="min-h-11" onClick={() => openFrom("menu", "send")}>
            {url === null ? SEND : "Trocar foto do campeão"}
          </DropdownMenuItem>
          {url === null ? null : (
            <DropdownMenuItem variant="destructive" className="min-h-11" onClick={() => openFrom("menu", "delete")}>
              Apagar foto do campeão
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null,
    forms: (
      <>
        <ChampionPhotoSheet {...write} url={url} isOpen={open === "send"} onSaved={finishSending} />
        <DeleteChampionPhoto {...write} isOpen={open === "delete"} />
      </>
    ),
  }
}
