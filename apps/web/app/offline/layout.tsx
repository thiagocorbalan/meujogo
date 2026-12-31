import type { ReactNode } from "react"
import { Document, documentMetadata } from "../document"
import { ThemeProvider } from "../theme-provider"

export const metadata = documentMetadata

/** Apart from the layout of the site, which reads the request: this one has to come ready from the build. */
export default function OfflineLayout({ children }: { children: ReactNode }) {
  return (
    <Document>
      <ThemeProvider>{children}</ThemeProvider>
    </Document>
  )
}
