import type { ReactNode } from "react"

/** The white block that holds the fields of a form. */
export function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">{children}</div>
}
