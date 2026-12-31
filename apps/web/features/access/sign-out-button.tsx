"use client"

import { useRef } from "react"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { iconPath } from "@meujogo/ui/icons"
import { useAccountId } from "./access-query"
import { UnsentQuestion } from "./unsent-question"
import { useSignOut } from "./use-sign-out"

export function SignOutHeaderButton() {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const signingOut = useSignOut(useAccountId())

  return (
    <>
      <HeaderButton ref={buttonRef} icon={iconPath("sign-out")} label="Sair" disabled={signingOut.isLeaving} onClick={signingOut.leave} />
      <UnsentQuestion signingOut={signingOut} finalFocus={() => buttonRef.current} />
    </>
  )
}
