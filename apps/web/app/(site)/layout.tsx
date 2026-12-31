import { headers } from "next/headers"
import type { ReactNode } from "react"
import { WorkerRegistration } from "../../features/offline/worker-registration"
import { Document, documentMetadata } from "../document"
import { Providers } from "../providers"

export const metadata = documentMetadata

/** Reading the request also keeps every page out of the build, where Next could not put the nonce on its scripts. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined

  return (
    <Document>
      <Providers nonce={nonce}>{children}</Providers>
      <WorkerRegistration />
    </Document>
  )
}
