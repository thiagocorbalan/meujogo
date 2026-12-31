import type { Metadata } from "next"
import { MembersScreen } from "../../../../../../../features/members/members-screen"

export const metadata: Metadata = { title: "Membros" }

export default function Page() {
  return <MembersScreen />
}
