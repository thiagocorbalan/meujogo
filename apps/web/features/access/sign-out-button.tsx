"use client"

import { useState } from "react"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { signOut } from "./sign-out"

export function SignOutHeaderButton() {
  const [isLeaving, setIsLeaving] = useState(false)

  async function leave() {
    setIsLeaving(true)
    const failure = await signOut()
    if (failure === null) return
    if (failure.kind === "refused") {
      toast.error(failure.text)
    } else {
      toast.error(CONNECTION_ERROR_TEXT, { action: { label: "Tentar de novo", onClick: () => void leave() } })
    }
    setIsLeaving(false)
  }

  return <HeaderButton icon={iconPath("sign-out")} label="Sair" disabled={isLeaving} onClick={() => void leave()} />
}
