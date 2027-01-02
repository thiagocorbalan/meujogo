import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"

/*
 * Everything on a plate is measured in `--u`, which is 1/240 of its width, and placed by a fraction of its height: the
 * same numbers that compose the plates of the brand, at any size.
 */

type TitlePlateProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** Address of the picture of the plate, which has no text. */
  plate: string
  /** What a screen reader says instead of everything on the plate. Empty makes it decorative. */
  label: string
  children: React.ReactNode
}

/** A plate of the brand with what goes on it, as wide as the class says. */
function TitlePlate({ plate, label, className, children, ...props }: TitlePlateProps) {
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cn("@container relative aspect-[480/696] w-full shrink-0 select-none", className)}
      {...props}
    >
      <div className="absolute inset-0 text-purple [--u:calc(100cqw/240)]">
        <img src={plate} alt="" width={480} height={696} decoding="async" className="absolute inset-0 size-full" />
        {children}
        <BrandMark
          variant="symbol"
          label=""
          className="absolute top-[90.5%] left-1/2 h-[calc(18*var(--u))] -translate-1/2"
        />
      </div>
    </div>
  )
}

/** Where the text touches its height: with this line, Rajdhani has the baseline at 0.93 em and the middle of a capital at 0.6085 em. */
const ANCHORS = {
  baseline: "origin-[50%_72.9%] -translate-y-[0.93em]",
  middle: "origin-[50%_47.7%] -translate-y-[0.6085em]",
} as const

type PlateTextProps = {
  anchor?: keyof typeof ANCHORS
  /** The height on the plate and the most that it can be wide. */
  className: string
  /** The font. */
  textClassName: string
  children: React.ReactNode
}

/** One line that shrinks to the width that it has, down to half of its size, where it is cut. */
function PlateText({ anchor = "baseline", className, textClassName, children }: PlateTextProps) {
  return (
    <div className={cn("absolute left-1/2 flex h-0 -translate-x-1/2 justify-center", className)}>
      <span
        ref={shrinkToFit}
        className={cn("h-max max-w-[200%] shrink-0 truncate font-num leading-[1.276]", ANCHORS[anchor], textClassName)}
      >
        {children}
      </span>
    </div>
  )
}

/** Scales instead of changing the font size, which would change the width that is measured. */
function shrinkToFit(text: HTMLElement | null) {
  const room = text?.parentElement
  if (!text || !room) return
  const observer = new ResizeObserver(() => {
    text.style.scale = String(text.offsetWidth > room.clientWidth ? room.clientWidth / text.offsetWidth : 1)
  })
  observer.observe(text)
  observer.observe(room)
  return () => observer.disconnect()
}

/** "1º". The font has no "º", so a small raised O stands for it. */
function Ordinal({ value }: { value: number }) {
  return (
    <>
      {value}
      <span className="relative -top-[1.05em] ml-[0.16em] text-[0.38em]">O</span>
    </>
  )
}

export { TitlePlate, PlateText, Ordinal }
export type { TitlePlateProps }
