import type { ReactNode } from "react"
import { DetailScreen } from "./detail-screen"
import { EmptyScreen } from "./empty-screen"

/** Holds the address of a screen that does not exist yet. */
export function UpcomingScreen({ title, parentPath, action }: { title: string; parentPath: string; action?: ReactNode }) {
  return (
    <DetailScreen title={title} parentPath={parentPath}>
      <EmptyScreen title="Esta tela chega em breve." action={action} />
    </DetailScreen>
  )
}
