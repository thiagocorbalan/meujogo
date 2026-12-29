"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ProfileButton } from "@meujogo/ui/components/mj/header"
import { Button, buttonVariants } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { useAccess } from "../access/access-query"
import { AccountAvatar } from "../access/account-avatar"
import { SignOutHeaderButton } from "../access/sign-out-button"
import { EmptyScreen } from "../group-shell/empty-screen"
import { WaitingRequests } from "./waiting-requests"

/** For who is in no group yet. */
export function WelcomeScreen() {
  const router = useRouter()
  const { access } = useAccess()
  const [isNoticeOpen, setIsNoticeOpen] = useState(false)

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <header className="flex h-topbar shrink-0 items-center justify-end gap-3 bg-surface px-4">
        <SignOutHeaderButton />
        {access.status === "signed_in" ? (
          <ProfileButton avatar={<AccountAvatar account={access.account} />} onClick={() => router.push("/account")} />
        ) : null}
      </header>
      <main className="flex flex-1 flex-col p-4">
        <EmptyScreen
          level="h1"
          title="Bora montar o seu racha?"
          description="Crie o grupo da sua pelada ou peça o link de convite para quem organiza."
          action={
            <>
              <WaitingRequests />
              <Link href="/new-group" className={buttonVariants({ className: "w-full" })}>
                Criar grupo
              </Link>
              <Button variant="secondary" className="w-full" onClick={() => setIsNoticeOpen(true)}>
                Tenho um convite
              </Button>
            </>
          }
        />
      </main>
      <Sheet open={isNoticeOpen} onOpenChange={setIsNoticeOpen}>
        <SheetContent side="bottom" className="mx-auto w-full max-w-2xl pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <SheetHeader className="pr-14">
            <SheetTitle>Tenho um convite</SheetTitle>
            <SheetDescription>Abra o link que o organizador mandou no WhatsApp.</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>
    </div>
  )
}
