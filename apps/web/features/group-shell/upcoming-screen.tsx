import { DetailScreen } from "./detail-screen"
import { EmptyScreen } from "./empty-screen"

/** Holds the address of a screen that does not exist yet. */
export function UpcomingScreen({ title, parentPath }: { title: string; parentPath: string }) {
  return (
    <DetailScreen title={title} parentPath={parentPath}>
      <EmptyScreen title="Esta tela chega em breve." />
    </DetailScreen>
  )
}
