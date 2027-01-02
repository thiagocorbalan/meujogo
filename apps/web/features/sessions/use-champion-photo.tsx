import { useRef, useState, type ReactNode } from "react"
import type { Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PhotoFrame } from "@meujogo/ui/components/mj/photo-frame"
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
export function useChampionPhoto({ slug, session, accountId, url, alt, canManage }: ChampionPhotoOptions): ChampionPhotoParts {
  const menuRef = useRef<HTMLButtonElement>(null)
  const rowRef = useRef<HTMLButtonElement>(null)
  const placeRef = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState<"send" | "delete" | null>(null)
  const write = { slug, sessionId: session.id, accountId, onClose: () => setOpen(null), finalFocus }

  function openFrom(opener: HTMLElement | null, form: "send" | "delete") {
    returnTo.current = opener
    setOpen(form)
  }

  function finalFocus(): HTMLElement | false {
    if (returnTo.current?.isConnected) return returnTo.current
    queueMicrotask(focusTitle)
    return false
  }

  function finishSending() {
    // The row gives its place to the photo.
    if (returnTo.current === rowRef.current) returnTo.current = placeRef.current
    setOpen(null)
  }

  return {
    shown:
      url !== null || canManage ? (
        <div
          ref={placeRef}
          tabIndex={-1}
          className="rounded-xl outline-none empty:hidden focus-visible:ring-3 focus-visible:ring-ring"
        >
          <PhotoFrame
            source={url}
            alt={alt}
            fallback={
              canManage ? (
                <ListGroup>
                  <ListRow
                    buttonRef={rowRef}
                    start={<Icon path={iconPath("photo")} className="size-5 text-ink" />}
                    title={SEND}
                    chevron
                    onClick={() => openFrom(rowRef.current, "send")}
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
          <DropdownMenuItem className="min-h-11" onClick={() => openFrom(menuRef.current, "send")}>
            {url === null ? SEND : "Trocar foto do campeão"}
          </DropdownMenuItem>
          {url === null ? null : (
            <DropdownMenuItem variant="destructive" className="min-h-11" onClick={() => openFrom(menuRef.current, "delete")}>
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
