import { notFound } from "next/navigation"

/** Without a page of the site, an address that does not exist would get the static 404 of Next, with no nonce. */
export default function Page() {
  notFound()
}
