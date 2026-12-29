import type { ComponentProps } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

type LeaveLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string
  /** Decides when the link may leave the screen. What opens in another tab does not leave it. */
  onLeave: (leave: () => void) => void
}

/** A link in a screen with something to lose. */
export function LeaveLink({ href, onLeave, ...props }: LeaveLinkProps) {
  const router = useRouter()

  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        event.preventDefault()
        onLeave(() => router.push(href))
      }}
    />
  )
}
