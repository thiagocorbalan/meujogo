import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"

type CardCarouselProps = React.ComponentProps<"div"> & { "aria-label": string }

/** Cards side by side that scroll without taking the page along. It has the focus itself, so that the arrows scroll it. */
function CardCarousel({ className, children, ...props }: CardCarouselProps) {
  return (
    <div
      role="region"
      tabIndex={0}
      data-slot="card-carousel"
      className={cn(
        "snap-x snap-proximity scroll-px-4 overflow-x-auto overscroll-x-contain rounded-xl py-1 outline-none [scrollbar-width:none] focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset",
        className
      )}
      {...props}
    >
      {/* As wide as the cards, so that the space after the last one is scrolled too. */}
      <ul className="flex w-max gap-3 px-4">
        {React.Children.map(children, (card) => (
          <li className="snap-start">{card}</li>
        ))}
      </ul>
    </div>
  )
}

export { CardCarousel }
export type { CardCarouselProps }
