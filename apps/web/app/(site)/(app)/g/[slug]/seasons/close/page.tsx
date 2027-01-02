import type { Metadata } from "next"
import { CloseSeasonScreen } from "../../../../../../../features/seasons/close-season-screen"

export const metadata: Metadata = { title: "Encerrar temporada" }

export default function Page() {
  return <CloseSeasonScreen />
}
