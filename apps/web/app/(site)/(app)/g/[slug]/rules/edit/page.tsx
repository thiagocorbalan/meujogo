import type { Metadata } from "next"
import { RulesEditScreen } from "../../../../../../../features/rules/rules-edit-screen"

export const metadata: Metadata = { title: "Editar regras" }

export default function Page() {
  return <RulesEditScreen />
}
