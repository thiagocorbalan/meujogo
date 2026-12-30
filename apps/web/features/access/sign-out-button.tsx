"use client"

import { useState } from "react"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQueryClient } from "@tanstack/react-query"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { useAccountEmail } from "./access-query"
import { signOut } from "./sign-out"

export function SignOutHeaderButton() {
  const queryClient = useQueryClient()
  const email = useAccountEmail()
  const [isLeaving, setIsLeaving] = useState(false)

  async function leave() {
    setIsLeaving(true)
    const failure = await signOut(queryClient, email)
    if (failure === null) return
    if (failure.kind === "refused") {
      toast.error(failure.text)
    } else if (failure.kind === "no_answer") {
      toast.error(CONNECTION_ERROR_TEXT, { action: { label: "Tentar de novo", onClick: () => void leave() } })
    }
    setIsLeaving(false)
  }

  return <HeaderButton icon={iconPath("sign-out")} label="Sair" disabled={isLeaving} onClick={() => void leave()} />
}
