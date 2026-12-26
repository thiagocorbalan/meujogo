import type { Metadata } from "next"
import { SignOutButton } from "../../../features/access/sign-out-button"
import { UpcomingScreen } from "../../../features/group-shell/upcoming-screen"

export const metadata: Metadata = { title: "Minha conta" }

export default function Page() {
  return <UpcomingScreen title="Minha conta" parentPath="/" action={<SignOutButton />} />
}
